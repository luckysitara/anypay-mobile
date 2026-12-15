const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withMainApplication,
  withProjectBuildGradle,
  withAppBuildGradle,
  withGradleProperties,
  withDangerousMod,
} = require('@expo/config-plugins');

const AID_XML = `<?xml version="1.0" encoding="utf-8"?>
<host-apdu-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:description="@string/anypay_nfc_service_desc"
    android:requireDeviceUnlock="true">
    <aid-group android:description="@string/anypay_nfc_aid_desc" android:category="other">
        <aid-filter android:name="D2760000850101" />
    </aid-group>
</host-apdu-service>
`;

const HCE_SERVICE_KT = `package com.anypay.mobile.nfc

import android.nfc.NdefMessage
import android.nfc.NdefRecord
import android.nfc.cardemulation.HostApduService
import android.os.Bundle

/**
 * NFC Forum Type 4 Tag (NDEF) Host Card Emulation service.
 * When a merchant has an active Solana Pay charge open in AnyPay,
 * this service broadcasts the live solana: URI over NFC so a buyer's
 * phone touching the seller's phone reads the invoice instantly.
 */
class AnyPayNfcHceService : HostApduService() {

    companion object {
        @Volatile
        var activePayloadUri: String? = null

        private val SW_OK = byteArrayOf(0x90.toByte(), 0x00.toByte())
        private val SW_NOT_FOUND = byteArrayOf(0x6A.toByte(), 0x82.toByte())
        private val SW_UNKNOWN = byteArrayOf(0x6F.toByte(), 0x00.toByte())

        // Standard NFC Forum Type 4 NDEF Application AID: D2760000850101
        private val NDEF_AID = byteArrayOf(
            0xD2.toByte(), 0x76.toByte(), 0x00.toByte(), 0x00.toByte(),
            0x85.toByte(), 0x01.toByte(), 0x01.toByte()
        )

        // Capability Container (CC) file E103:
        // CCLEN=000F, Version=2.0, MLe=003B, MLc=0034, NDEF File Ctrl TLV: FileID=E104, MaxSize=0800 (2048B), Read=00, Write=FF
        private val CC_FILE = byteArrayOf(
            0x00, 0x0F, 0x20, 0x00, 0x3B, 0x00, 0x34,
            0x04, 0x06, 0xE1.toByte(), 0x04, 0x08, 0x00, 0x00, 0xFF.toByte()
        )
    }

    private var selectedFile: Int = 0 // 1 = CC (E103), 2 = NDEF (E104)

    private fun buildNdefFile(): ByteArray? {
        val uri = activePayloadUri?.trim()
        if (uri.isNullOrEmpty()) return null
        val msg = NdefMessage(arrayOf(NdefRecord.createUri(uri)))
        val payload = msg.toByteArray()
        val len = payload.size
        val file = ByteArray(len + 2)
        file[0] = ((len shr 8) and 0xFF).toByte()
        file[1] = (len and 0xFF).toByte()
        System.arraycopy(payload, 0, file, 2, len)
        return file
    }

    override fun processCommandApdu(commandApdu: ByteArray?, extras: Bundle?): ByteArray {
        if (commandApdu == null || commandApdu.size < 4) return SW_UNKNOWN

        val uri = activePayloadUri
        if (uri.isNullOrEmpty()) return SW_NOT_FOUND

        val cla = commandApdu[0].toInt() and 0xFF
        val ins = commandApdu[1].toInt() and 0xFF
        val p1 = commandApdu[2].toInt() and 0xFF
        val p2 = commandApdu[3].toInt() and 0xFF

        // SELECT command (00 A4 ...)
        if (cla == 0x00 && ins == 0xA4) {
            // SELECT by AID (P1=04, P2=00)
            if (p1 == 0x04 && p2 == 0x00 && commandApdu.size >= 5) {
                val lc = commandApdu[4].toInt() and 0xFF
                if (commandApdu.size >= 5 + lc) {
                    val aid = commandApdu.copyOfRange(5, 5 + lc)
                    if (aid.contentEquals(NDEF_AID)) {
                        selectedFile = 0
                        return SW_OK
                    }
                }
                return SW_NOT_FOUND
            }
            // SELECT file by ID (P1=00, P2=0C, Lc=02)
            if (p1 == 0x00 && (p2 == 0x0C || p2 == 0x00) && commandApdu.size >= 7) {
                val f1 = commandApdu[5].toInt() and 0xFF
                val f2 = commandApdu[6].toInt() and 0xFF
                if (f1 == 0xE1 && f2 == 0x03) {
                    selectedFile = 1
                    return SW_OK
                }
                if (f1 == 0xE1 && f2 == 0x04) {
                    selectedFile = 2
                    return SW_OK
                }
                return SW_NOT_FOUND
            }
        }

        // READ BINARY command (00 B0 P1 P2 Le)
        if (cla == 0x00 && ins == 0xB0 && commandApdu.size >= 5) {
            val offset = (p1 shl 8) or p2
            val leRaw = commandApdu[4].toInt() and 0xFF
            val le = if (leRaw == 0) 256 else leRaw

            val data = when (selectedFile) {
                1 -> CC_FILE
                2 -> buildNdefFile() ?: return SW_NOT_FOUND
                else -> return SW_NOT_FOUND
            }

            if (offset >= data.size) return SW_NOT_FOUND
            val end = minOf(offset + le, data.size)
            val slice = data.copyOfRange(offset, end)
            val response = ByteArray(slice.size + 2)
            System.arraycopy(slice, 0, response, 0, slice.size)
            response[slice.size] = 0x90.toByte()
            response[slice.size + 1] = 0x00.toByte()
            return response
        }

        return SW_UNKNOWN
    }

    override fun onDeactivated(reason: Int) {
        selectedFile = 0
    }
}
`;

const NFC_MODULE_KT = `package com.anypay.mobile.nfc

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.nfc.NdefMessage
import android.nfc.NdefRecord
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.nfc.tech.IsoDep
import android.nfc.tech.Ndef
import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

class AnyPayNfcModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "AnyPayNfc"

    @ReactMethod
    fun addListener(eventName: String) {
        // Required for NativeEventEmitter
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // Required for NativeEventEmitter
    }

    @ReactMethod
    fun getStatus(promise: Promise) {
        val adapter = NfcAdapter.getDefaultAdapter(reactContext)
        val map = Arguments.createMap()
        map.putBoolean("supported", adapter != null)
        map.putBoolean("enabled", adapter?.isEnabled == true)
        map.putBoolean("broadcasting", !AnyPayNfcHceService.activePayloadUri.isNullOrEmpty())
        promise.resolve(map)
    }

    @ReactMethod
    fun startBroadcasting(uri: String, promise: Promise) {
        val clean = uri.trim()
        if (clean.isEmpty() || !clean.startsWith("solana:", ignoreCase = true) || clean.length > 2000) {
            promise.reject("INVALID_URI", "URI must be a valid solana: payment link under 2000 characters")
            return
        }
        AnyPayNfcHceService.activePayloadUri = clean
        promise.resolve(true)
    }

    @ReactMethod
    fun stopBroadcasting(promise: Promise) {
        AnyPayNfcHceService.activePayloadUri = null
        promise.resolve(true)
    }

    @ReactMethod
    fun startReader(promise: Promise) {
        val activity: Activity? = currentActivity
        val adapter = NfcAdapter.getDefaultAdapter(reactContext)
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "No active Android activity")
            return
        }
        if (adapter == null) {
            promise.reject("NO_NFC", "NFC hardware is not available on this device")
            return
        }
        if (!adapter.isEnabled) {
            promise.reject("NFC_DISABLED", "Please turn on NFC in Android Settings")
            return
        }

        // Pause own HCE broadcasting while reading another phone to prevent collision
        AnyPayNfcHceService.activePayloadUri = null

        val flags = NfcAdapter.FLAG_READER_NFC_A or
            NfcAdapter.FLAG_READER_NFC_B or
            NfcAdapter.FLAG_READER_NFC_F or
            NfcAdapter.FLAG_READER_NFC_V

        activity.runOnUiThread {
            try {
                adapter.enableReaderMode(
                    activity,
                    { tag: Tag -> handleTag(tag) },
                    flags,
                    null
                )
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("READER_ERR", e.message ?: "Failed to start NFC reader")
            }
        }
    }

    @ReactMethod
    fun stopReader(promise: Promise) {
        val activity: Activity? = currentActivity
        val adapter = NfcAdapter.getDefaultAdapter(reactContext)
        if (activity != null && adapter != null) {
            activity.runOnUiThread {
                try {
                    adapter.disableReaderMode(activity)
                } catch (_: Exception) {}
                promise.resolve(true)
            }
        } else {
            promise.resolve(true)
        }
    }

    @ReactMethod
    fun pinPortfolioWidget(promise: Promise) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            promise.resolve(false)
            return
        }
        try {
            val mgr = AppWidgetManager.getInstance(reactContext)
            if (!mgr.isRequestPinAppWidgetSupported) {
                promise.resolve(false)
                return
            }
            val provider = ComponentName(reactContext, "com.anypay.mobile.widget.PortfolioWidget")
            val accepted = mgr.requestPinAppWidget(provider, null, null)
            promise.resolve(accepted)
        } catch (e: Exception) {
            promise.reject("PIN_WIDGET_ERR", e.message ?: "Unable to pin widget")
        }
    }

    private fun handleTag(tag: Tag) {
        val uri = readViaNdef(tag) ?: readViaIsoDepHce(tag)
        if (!uri.isNullOrEmpty()) {
            emitEvent("AnyPayNfcRead", uri)
        }
    }

    private fun readViaNdef(tag: Tag): String? {
        val ndef = Ndef.get(tag) ?: return null
        return try {
            ndef.connect()
            val msg = ndef.ndefMessage ?: ndef.cachedNdefMessage
            extractUri(msg)
        } catch (_: Exception) {
            null
        } finally {
            try { ndef.close() } catch (_: Exception) {}
        }
    }

    private fun readViaIsoDepHce(tag: Tag): String? {
        val isoDep = IsoDep.get(tag) ?: return null
        return try {
            isoDep.connect()
            isoDep.timeout = 4000

            // 1. SELECT NDEF Application AID (D2760000850101)
            val selectAid = byteArrayOf(
                0x00, 0xA4.toByte(), 0x04, 0x00, 0x07,
                0xD2.toByte(), 0x76.toByte(), 0x00, 0x00, 0x85.toByte(), 0x01, 0x01,
                0x00
            )
            if (!isSuccess(isoDep.transceive(selectAid))) return null

            // 2. SELECT NDEF File (E104)
            val selectNdef = byteArrayOf(
                0x00, 0xA4.toByte(), 0x00, 0x0C, 0x02, 0xE1.toByte(), 0x04
            )
            if (!isSuccess(isoDep.transceive(selectNdef))) return null

            // 3. READ NLEN (first 2 bytes)
            val readLenCmd = byteArrayOf(0x00, 0xB0.toByte(), 0x00, 0x00, 0x02)
            val lenResp = isoDep.transceive(readLenCmd)
            if (!isSuccess(lenResp) || lenResp.size < 4) return null

            val ndefLen = ((lenResp[0].toInt() and 0xFF) shl 8) or (lenResp[1].toInt() and 0xFF)
            if (ndefLen <= 0 || ndefLen > 2048) return null

            // 4. READ NDEF payload in chunks of 48 bytes
            val buffer = ByteArray(ndefLen)
            var offset = 0
            while (offset < ndefLen) {
                val chunk = minOf(48, ndefLen - offset)
                val fileOffset = offset + 2
                val readCmd = byteArrayOf(
                    0x00,
                    0xB0.toByte(),
                    ((fileOffset shr 8) and 0xFF).toByte(),
                    (fileOffset and 0xFF).toByte(),
                    chunk.toByte()
                )
                val resp = isoDep.transceive(readCmd)
                if (!isSuccess(resp) || resp.size < 2) return null
                val bytesRead = resp.size - 2
                System.arraycopy(resp, 0, buffer, offset, minOf(bytesRead, ndefLen - offset))
                offset += bytesRead
                if (bytesRead == 0) break
            }

            val msg = NdefMessage(buffer)
            extractUri(msg)
        } catch (_: Exception) {
            null
        } finally {
            try { isoDep.close() } catch (_: Exception) {}
        }
    }

    private fun isSuccess(resp: ByteArray?): Boolean {
        if (resp == null || resp.size < 2) return false
        val sw1 = resp[resp.size - 2].toInt() and 0xFF
        val sw2 = resp[resp.size - 1].toInt() and 0xFF
        return sw1 == 0x90 && sw2 == 0x00
    }

    private fun extractUri(msg: NdefMessage?): String? {
        if (msg == null) return null
        for (record in msg.records) {
            val uri = record.toUri()
            if (uri != null) return uri.toString()
            if (record.tnf == NdefRecord.TNF_WELL_KNOWN && record.type.contentEquals(NdefRecord.RTD_TEXT)) {
                val payload = record.payload
                if (payload.isNotEmpty()) {
                    val langLen = payload[0].toInt() and 0x3F
                    if (payload.size > langLen + 1) {
                        return String(payload, langLen + 1, payload.size - langLen - 1, Charsets.UTF_8)
                    }
                }
            }
        }
        return null
    }

    private fun emitEvent(eventName: String, uri: String) {
        val params = Arguments.createMap()
        params.putString("uri", uri)
        reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(eventName, params)
    }
}
`;

const NFC_PACKAGE_KT = `package com.anypay.mobile.nfc

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class AnyPayNfcPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(AnyPayNfcModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}
`;

function withAnyPayNfc(config) {
  // 1. Add NFC permissions, features, and HCE service to AndroidManifest.xml
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;

    manifest['uses-permission'] = manifest['uses-permission'] || [];
    const hasNfcPerm = manifest['uses-permission'].some(
      (p) => p.$?.['android:name'] === 'android.permission.NFC'
    );
    if (!hasNfcPerm) {
      manifest['uses-permission'].push({
        $: { 'android:name': 'android.permission.NFC' },
      });
    }

    manifest['uses-feature'] = manifest['uses-feature'] || [];
    for (const feat of ['android.hardware.nfc', 'android.hardware.nfc.hce']) {
      if (!manifest['uses-feature'].some((f) => f.$?.['android:name'] === feat)) {
        manifest['uses-feature'].push({
          $: { 'android:name': feat, 'android:required': 'false' },
        });
      }
    }

    const app = manifest.application?.[0];
    if (app) {
      app.service = app.service || [];
      const hasHce = app.service.some(
        (s) => s.$?.['android:name'] === '.nfc.AnyPayNfcHceService'
      );
      if (!hasHce) {
        app.service.push({
          $: {
            'android:name': '.nfc.AnyPayNfcHceService',
            'android:exported': 'true',
            'android:permission': 'android.permission.BIND_NFC_SERVICE',
          },
          'intent-filter': [
            {
              action: [
                {
                  $: { 'android:name': 'android.nfc.cardemulation.action.HOST_APDU_SERVICE' },
                },
              ],
            },
          ],
          'meta-data': [
            {
              $: {
                'android:name': 'android.nfc.cardemulation.host_apdu_service',
                'android:resource': '@xml/anypay_aid_list',
              },
            },
          ],
        });
      }

      // Add solana: deep link + NDEF_DISCOVERED on MainActivity so tapping a seller phone opens AnyPay
      const mainActivity = app.activity?.find(
        (a) => a.$?.['android:name'] === '.MainActivity'
      );
      if (mainActivity) {
        mainActivity['intent-filter'] = mainActivity['intent-filter'] || [];
        const hasSolanaNdef = mainActivity['intent-filter'].some((f) =>
          f.data?.some((d) => d.$?.['android:scheme'] === 'solana')
        );
        if (!hasSolanaNdef) {
          mainActivity['intent-filter'].push({
            action: [{ $: { 'android:name': 'android.nfc.action.NDEF_DISCOVERED' } }],
            category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
            data: [{ $: { 'android:scheme': 'solana' } }],
          });
          mainActivity['intent-filter'].push({
            action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
            category: [
              { $: { 'android:name': 'android.intent.category.DEFAULT' } },
              { $: { 'android:name': 'android.intent.category.BROWSABLE' } },
            ],
            data: [{ $: { 'android:scheme': 'solana' } }],
          });
        }
      }
    }

    return cfg;
  });

  // 2. Write Kotlin files + XML resources
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const root = cfg.modRequest.platformProjectRoot;
      const nfcDir = path.join(root, 'app/src/main/java/com/anypay/mobile/nfc');
      fs.mkdirSync(nfcDir, { recursive: true });
      fs.writeFileSync(path.join(nfcDir, 'AnyPayNfcHceService.kt'), HCE_SERVICE_KT);
      fs.writeFileSync(path.join(nfcDir, 'AnyPayNfcModule.kt'), NFC_MODULE_KT);
      fs.writeFileSync(path.join(nfcDir, 'AnyPayNfcPackage.kt'), NFC_PACKAGE_KT);

      const xmlDir = path.join(root, 'app/src/main/res/xml');
      fs.mkdirSync(xmlDir, { recursive: true });
      fs.writeFileSync(path.join(xmlDir, 'anypay_aid_list.xml'), AID_XML);

      // Add string resources for HCE service description
      const stringsPath = path.join(root, 'app/src/main/res/values/strings.xml');
      if (fs.existsSync(stringsPath)) {
        let strings = fs.readFileSync(stringsPath, 'utf8');
        if (!strings.includes('anypay_nfc_service_desc')) {
          strings = strings.replace(
            '</resources>',
            '  <string name="anypay_nfc_service_desc">AnyPay Tap-to-Pay (Solana Pay NFC)</string>\n  <string name="anypay_nfc_aid_desc">AnyPay Solana Pay Invoice</string>\n</resources>'
          );
          fs.writeFileSync(stringsPath, strings);
        }
      }

      return cfg;
    },
  ]);

  // 3. Register AnyPayNfcPackage() in MainApplication.kt
  config = withMainApplication(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('com.anypay.mobile.nfc.AnyPayNfcPackage')) {
      contents = contents.replace(
        'import com.facebook.react.PackageList',
        'import com.facebook.react.PackageList\nimport com.anypay.mobile.nfc.AnyPayNfcPackage'
      );
    }
    if (!contents.includes('add(AnyPayNfcPackage())')) {
      contents = contents.replace(
        'PackageList(this).packages.apply {',
        'PackageList(this).packages.apply {\n              add(AnyPayNfcPackage())'
      );
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  // 4. Pin Kotlin 1.9.25 in root android/build.gradle so Gradle always builds cleanly
  config = withProjectBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    contents = contents.replace(
      "classpath('org.jetbrains.kotlin:kotlin-gradle-plugin')",
      'classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:${kotlinVersion}")'
    );
    if (!contents.includes("kotlinVersion = findProperty('android.kotlinVersion')")) {
      contents = contents.replace(
        'buildscript {\n    ext {',
        "buildscript {\n    ext {\n        kotlinVersion = findProperty('android.kotlinVersion') ?: '1.9.25'"
      );
    }
    if (!contents.includes('resolutionStrategy.force "org.jetbrains.kotlin:kotlin-stdlib')) {
      contents = contents.replace(
        'allprojects {\n    repositories {',
        'allprojects {\n    configurations.all {\n        resolutionStrategy.force "org.jetbrains.kotlin:kotlin-stdlib:${rootProject.ext.kotlinVersion}"\n        resolutionStrategy.force "org.jetbrains.kotlin:kotlin-stdlib-jdk7:${rootProject.ext.kotlinVersion}"\n        resolutionStrategy.force "org.jetbrains.kotlin:kotlin-stdlib-jdk8:${rootProject.ext.kotlinVersion}"\n    }\n    repositories {'
      );
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  // 5. Compress native .so libs & target 64-bit ABIs (Seeker/phones + x86_64 emulators)
  config = withGradleProperties(config, (cfg) => {
    const setProp = (key, value) => {
      const existing = cfg.modResults.find((item) => item.type === 'property' && item.key === key);
      if (existing) {
        existing.value = value;
      } else {
        cfg.modResults.push({ type: 'property', key, value });
      }
    };
    setProp('org.gradle.jvmargs', '-Xmx4096m -XX:MaxMetaspaceSize=1024m');
    setProp('expo.useLegacyPackaging', 'true');
    setProp('reactNativeArchitectures', 'arm64-v8a,x86_64');
    return cfg;
  });

  // Also filter transitive AAR native libs (e.g. ML Kit barcode scanner) to 64-bit ABIs
  config = withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes("abiFilters 'arm64-v8a', 'x86_64'")) {
      contents = contents.replace(
        'defaultConfig {\n',
        "defaultConfig {\n        ndk {\n            abiFilters 'arm64-v8a', 'x86_64'\n        }\n"
      );
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  return config;
}

module.exports = withAnyPayNfc;

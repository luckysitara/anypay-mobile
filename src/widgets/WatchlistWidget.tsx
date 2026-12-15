import React from 'react';
import { FlexWidget, ImageWidget, TextWidget } from 'react-native-android-widget';

export interface WatchlistAlert {
  tokenSymbol: string;
  logoUri?: string;
  alertType: 'above' | 'below';
  threshold: string;
  currentPrice: string;
  distance: string;
  isTriggered: boolean;
}

export interface WatchlistData {
  alerts: WatchlistAlert[];
  activeCount: number;
  triggeredCount: number;
  updatedAt: string;
}

const ANYPAY_ICON = require('../assets/icon.png');

export function WatchlistWidget({ data }: { data: WatchlistData }) {
  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        padding: 16,
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
      clickAction="OPEN_APP"
    >
      {/* Header */}
      <FlexWidget
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          width: 'match_parent',
        }}
      >
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
          <ImageWidget
            image={ANYPAY_ICON}
            imageWidth={24}
            imageHeight={24}
            radius={12}
            resizeMode="cover"
            style={{ marginRight: 6 }}
          />
          <TextWidget
            text="Watchlist"
            style={{ fontSize: 14, fontWeight: '700', color: '#111827' }}
          />
        </FlexWidget>
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
          {data.triggeredCount > 0 ? (
            <FlexWidget
              style={{
                backgroundColor: '#FEF3C7',
                borderRadius: 8,
                paddingHorizontal: 6,
                paddingVertical: 2,
                marginRight: 6,
              }}
            >
              <TextWidget
                text={`${data.triggeredCount} fired`}
                style={{ fontSize: 10, fontWeight: '700', color: '#D97706' }}
              />
            </FlexWidget>
          ) : null}
          <TextWidget
            text={`${data.activeCount} active`}
            style={{ fontSize: 11, color: '#7C869B' }}
          />
          <FlexWidget
            style={{
              width: 24,
              height: 24,
              borderRadius: 12,
              backgroundColor: '#F3F5F9',
              alignItems: 'center',
              justifyContent: 'center',
              marginLeft: 8,
            }}
            clickAction="REFRESH"
          >
            <TextWidget
              text="↻"
              style={{ fontSize: 13, fontWeight: '700', color: '#09BE74' }}
            />
          </FlexWidget>
        </FlexWidget>
      </FlexWidget>

      {/* Alert rows */}
      <FlexWidget style={{ flexDirection: 'column', width: 'match_parent' }}>
        {data.alerts.length === 0 ? (
          <FlexWidget
            style={{
              width: 'match_parent',
              alignItems: 'center',
              justifyContent: 'center',
              paddingVertical: 12,
            }}
          >
            <TextWidget
              text="No alerts set"
              style={{ fontSize: 13, color: '#7C869B' }}
            />
            <TextWidget
              text="Tap to add price alerts"
              style={{ fontSize: 11, color: '#9CA3AF', marginTop: 4 }}
            />
          </FlexWidget>
        ) : (
          data.alerts.slice(0, 4).map((alert, i) => (
            <FlexWidget
              key={`alert-${i}`}
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                width: 'match_parent',
                marginTop: i > 0 ? 5 : 0,
                backgroundColor: alert.isTriggered ? '#FEF3C7' : '#F9FAFB',
                borderRadius: 8,
                paddingHorizontal: 8,
                paddingVertical: 6,
              }}
            >
              <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
                {alert.logoUri ? (
                  <ImageWidget
                    image={alert.logoUri as `https:${string}`}
                    imageWidth={22}
                    imageHeight={22}
                    radius={11}
                    resizeMode="cover"
                    style={{ marginRight: 7 }}
                  />
                ) : (
                  <FlexWidget
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      backgroundColor: '#E5EAF1',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginRight: 7,
                    }}
                  >
                    <TextWidget
                      text={alert.tokenSymbol.charAt(0)}
                      style={{ fontSize: 10, fontWeight: '700', color: '#4B5568' }}
                    />
                  </FlexWidget>
                )}
                <FlexWidget style={{ flexDirection: 'column' }}>
                  <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <TextWidget
                      text={alert.tokenSymbol}
                      style={{ fontSize: 13, fontWeight: '700', color: '#111827' }}
                    />
                    <TextWidget
                      text={alert.isTriggered ? ' !' : ` ${alert.alertType === 'above' ? '▲' : '▼'}`}
                      style={{
                        fontSize: 11,
                        fontWeight: '600',
                        color: alert.isTriggered ? '#D97706' : '#7C869B',
                        marginLeft: 4,
                      }}
                    />
                  </FlexWidget>
                  <TextWidget
                    text={`Now ${alert.currentPrice}`}
                    style={{ fontSize: 11, color: '#7C869B', marginTop: 1 }}
                  />
                </FlexWidget>
              </FlexWidget>
              <FlexWidget style={{ flexDirection: 'column', alignItems: 'flex-end' }}>
                <TextWidget
                  text={`Target ${alert.threshold}`}
                  style={{ fontSize: 11, fontWeight: '600', color: '#4B5568' }}
                />
                <TextWidget
                  text={alert.distance}
                  style={{
                    fontSize: 10,
                    fontWeight: '600',
                    color: alert.isTriggered ? '#D97706' : '#09BE74',
                    marginTop: 1,
                  }}
                />
              </FlexWidget>
            </FlexWidget>
          ))
        )}
      </FlexWidget>

      {/* Footer */}
      <FlexWidget
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          width: 'match_parent',
        }}
      >
        <TextWidget
          text={`Updated ${data.updatedAt}`}
          style={{ fontSize: 10, color: '#7C869B' }}
        />
        <TextWidget
          text="Powered by CoinGecko"
          style={{ fontSize: 10, color: '#7C869B' }}
        />
      </FlexWidget>
    </FlexWidget>
  );
}

import React from 'react';
import { FlexWidget, ImageWidget, TextWidget } from 'react-native-android-widget';

export interface PortfolioData {
  totalUsd: string;
  pnl24h: string;
  pnlPct: string;
  isPositive: boolean;
  tokens: Array<{
    symbol: string;
    logoUri?: string;
    usdBalance: string;
    changePct: string;
    isUp: boolean;
  }>;
  walletShort: string;
  updatedAt: string;
}

const ANYPAY_ICON = require('../assets/icon.png');

export function PortfolioWidget({ data }: { data: PortfolioData }) {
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
            text="AnyPay"
            style={{
              fontSize: 14,
              fontWeight: '700',
              color: '#111827',
            }}
          />
        </FlexWidget>
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TextWidget
            text={data.walletShort}
            style={{
              fontSize: 11,
              color: '#7C869B',
            }}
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

      {/* Balance + PnL */}
      <FlexWidget style={{ flexDirection: 'column' }}>
        <TextWidget
          text={data.totalUsd}
          style={{
            fontSize: 26,
            fontWeight: '800',
            color: '#111827',
          }}
        />
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
          <TextWidget
            text={`${data.isPositive ? '▲' : '▼'} ${data.pnl24h}`}
            style={{
              fontSize: 13,
              fontWeight: '600',
              color: data.isPositive ? '#09BE74' : '#E03E45',
            }}
          />
          <FlexWidget
            style={{
              backgroundColor: data.isPositive ? '#E6F9F0' : '#FCECED',
              borderRadius: 6,
              paddingHorizontal: 6,
              paddingVertical: 2,
              marginLeft: 6,
            }}
          >
            <TextWidget
              text={data.pnlPct}
              style={{
                fontSize: 11,
                fontWeight: '600',
                color: data.isPositive ? '#09BE74' : '#E03E45',
              }}
            />
          </FlexWidget>
          <TextWidget
            text="24h"
            style={{
              fontSize: 11,
              color: '#7C869B',
              marginLeft: 6,
            }}
          />
        </FlexWidget>
      </FlexWidget>

      {/* Token rows */}
      <FlexWidget style={{ flexDirection: 'column', width: 'match_parent' }}>
        {data.tokens.slice(0, 3).map((token, i) => (
          <FlexWidget
            key={`token-${i}`}
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              width: 'match_parent',
              marginTop: i > 0 ? 4 : 0,
            }}
          >
            <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
              {token.logoUri ? (
                <ImageWidget
                  image={token.logoUri as `https:${string}`}
                  imageWidth={20}
                  imageHeight={20}
                  radius={10}
                  resizeMode="cover"
                  style={{ marginRight: 6 }}
                />
              ) : (
                <FlexWidget
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 10,
                    backgroundColor: '#F2F4F8',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginRight: 6,
                  }}
                >
                  <TextWidget
                    text={token.symbol.charAt(0)}
                    style={{ fontSize: 10, fontWeight: '700', color: '#4B5568' }}
                  />
                </FlexWidget>
              )}
              <TextWidget
                text={token.symbol}
                style={{ fontSize: 12, fontWeight: '600', color: '#111827' }}
              />
            </FlexWidget>
            <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
              <TextWidget
                text={token.usdBalance}
                style={{ fontSize: 12, fontWeight: '500', color: '#4B5568' }}
              />
              <TextWidget
                text={token.changePct}
                style={{
                  fontSize: 11,
                  fontWeight: '600',
                  color: token.isUp ? '#09BE74' : '#E03E45',
                  marginLeft: 8,
                }}
              />
            </FlexWidget>
          </FlexWidget>
        ))}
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

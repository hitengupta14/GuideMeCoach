import React from 'react';
import { Image } from 'react-native';

interface BrandMarkProps {
  size?: number;
}

// The GuideMeCoach mark. Made by scripts/generate-brand-assets.mjs, so it matches the web and store icons.
// Decorative: screens show the name as text next to it.
export function BrandMark({ size = 64 }: BrandMarkProps) {
  return (
    <Image
      source={require('../../assets/brand-mark.png')}
      style={{ width: size, height: size }}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

import { useState } from 'react';
import { getHeroImage } from '../../shared/image-manifest';
import type { Hero } from '../data/heroes';
import { CardBack } from './CardBack';

interface HeroThumbProps {
  hero: Hero;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'h-8 w-8 rounded-[8px]',
  sm: 'h-10 w-10 rounded-[8px]',
  md: 'h-12 w-12 rounded-[8px]',
};

export function HeroThumb({ hero, size = 'sm', className = '' }: HeroThumbProps) {
  const [failedId, setFailedId] = useState<string | null>(null);
  const entry = getHeroImage(hero.id, hero.imageUrl);
  const src = entry.thumb ?? entry.card;
  const showImg = Boolean(src) && failedId !== hero.id;

  return (
    <div
      className={`relative shrink-0 overflow-hidden border border-[var(--border)] bg-[var(--surface-deep)] ${SIZE_CLASSES[size]} ${className}`}
      title={hero.name}
    >
      {showImg ? (
        <img
          src={src!}
          alt={hero.name}
          loading="lazy"
          onError={() => setFailedId(hero.id)}
          className={`h-full w-full ${
            hero.universe === 'pokemon' ? 'object-contain p-0.5' : 'object-cover'
          }`}
          style={{ objectPosition: entry.focalPoint || 'center 22%' }}
        />
      ) : (
        <CardBack size="sm" />
      )}
    </div>
  );
}

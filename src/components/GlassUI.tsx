import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface GlassPanelProps {
  children: ReactNode;
  className?: string;
  elevated?: boolean;
}

/**
 * Solid Direction B surface panel (#151922, 1px rgba(255,255,255,0.08) border).
 * Liquid glass blur is reserved exclusively for .glass-nav, .glass-dock, and .glass-dialog.
 */
export function GlassPanel({ children, className = '', elevated = false }: GlassPanelProps) {
  return (
    <div className={`${elevated ? 'glass-panel-elevated' : 'surface'} ${className}`}>
      {children}
    </div>
  );
}

type GlassVariant = 'yellow' | 'red' | 'cyan' | 'green' | 'ghost';

interface GlassButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GlassVariant;
  size?: 'sm' | 'md' | 'lg';
}

const VARIANT_CLASSES: Record<GlassVariant, string> = {
  yellow: 'glass-btn',
  red: 'glass-btn glass-btn-red',
  cyan: 'glass-btn glass-btn-cyan',
  green: 'glass-btn glass-btn-green',
  ghost: 'glass-btn glass-btn-ghost',
};

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'btn-sm',
  md: '',
  lg: 'min-h-[48px] px-6 py-3 text-[28px]',
};

export function GlassButton({
  variant = 'red',
  size = 'md',
  className = '',
  ...props
}: GlassButtonProps) {
  return (
    <button
      {...props}
      className={`${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
    />
  );
}

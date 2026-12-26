import React, {useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {AnimatePresence, motion} from 'motion/react';
import {Loader2, X} from 'lucide-react';
import {
  MOTION_EASE,
  MOTION_SPRING,
  modalBackdrop,
  modalContent,
  staggerContainer,
  staggerItem,
  useMotionTier,
  usePerspectiveTilt,
} from '../../motion';

export type GlassVariant = 'light' | 'surface' | 'medium' | 'strong' | 'gold' | 'inner';

const VARIANT_CLASSES: Record<GlassVariant, string> = {
  light: 'aevyra-glass-light',
  surface: 'aevyra-glass-surface',
  medium: 'aevyra-glass-medium',
  strong: 'aevyra-glass-strong',
  gold: 'aevyra-glass-gold',
  inner: 'aevyra-glass-inner',
};

export interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: GlassVariant;
  goldBorder?: boolean;
  interactive?: boolean;
  tilt?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const CARD_PADDING_CLASSES: Record<NonNullable<GlassCardProps['padding']>, string> = {
  none: '',
  sm: 'p-3.5',
  md: 'p-5',
  lg: 'p-6 sm:p-7',
};

export function GlassCard({
  variant = 'surface',
  goldBorder = false,
  interactive = false,
  tilt = false,
  padding = 'none',
  className = '',
  style,
  children,
  ...rest
}: GlassCardProps) {
  const {isReduced} = useMotionTier();
  const {ref, tiltEnabled, tiltHandlers} = usePerspectiveTilt<HTMLDivElement>({
    maxDeg: 5,
    liftPx: 4,
    enabled: tilt,
  });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    rest.onPointerMove?.(e);
    tiltHandlers.onPointerMove?.(e);
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    rest.onPointerLeave?.(e);
    tiltHandlers.onPointerLeave?.();
  };

  return (
    <div
      ref={ref}
      {...rest}
      onPointerMove={tiltEnabled ? handlePointerMove : rest.onPointerMove}
      onPointerLeave={tiltEnabled ? handlePointerLeave : rest.onPointerLeave}
      style={style}
      className={`rounded-[var(--radius-glass)] ${VARIANT_CLASSES[variant]} ${
        variant === 'inner' ? '' : 'aevyra-card-glow'
      } ${goldBorder ? 'border-[var(--glass-gold-border)]' : ''} ${
        tiltEnabled
          ? 'aevyra-tilt-card'
          : interactive && !isReduced
            ? 'hover:-translate-y-0.5 active:scale-[0.99]'
            : ''
      } ${CARD_PADDING_CLASSES[padding]} ${className}`}
    >
      {children}
    </div>
  );
}

export interface GlassPanelProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'section' | 'div' | 'form' | 'article';
  variant?: GlassVariant;
  goldBorder?: boolean;
  density?: 'compact' | 'default' | 'spacious';
}

const PANEL_DENSITY_CLASSES: Record<NonNullable<GlassPanelProps['density']>, string> = {
  compact: 'p-3.5 sm:p-4',
  default: 'p-4 sm:p-6',
  spacious: 'p-5 sm:p-8',
};

export function GlassPanel({
  as = 'section',
  variant = 'medium',
  goldBorder = false,
  density = 'default',
  className = '',
  children,
  ...rest
}: GlassPanelProps) {
  const Comp = as as React.ElementType;
  return (
    <Comp
      {...rest}
      className={`rounded-[var(--radius-glass)] ${VARIANT_CLASSES[variant]} ${
        variant === 'inner' ? '' : 'aevyra-card-glow'
      } ${goldBorder ? 'border-[var(--glass-gold-border)]' : ''} ${PANEL_DENSITY_CLASSES[density]} ${className}`}
    >
      {children}
    </Comp>
  );
}

export interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'gold' | 'primary' | 'glass' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  fullWidth?: boolean;
}

export function GlassButton({
  variant = 'glass',
  size = 'md',
  loading = false,
  fullWidth = false,
  disabled,
  className = '',
  children,
  ...rest
}: GlassButtonProps) {
  const sizeClass =
    size === 'sm'
      ? 'min-h-[38px] px-3.5 py-1.5 text-xs'
      : size === 'lg'
        ? 'min-h-[48px] px-6 py-3 text-sm'
        : 'min-h-[44px] px-4 py-2 text-xs sm:text-sm';

  const variantClass =
    variant === 'gold' || variant === 'primary'
          ? 'aevyra-gold-btn font-semibold rounded-full'
      : variant === 'ghost'
        ? 'rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--glass-light)] active:scale-[0.98]'
        : variant === 'danger'
          ? 'aevyra-glass-light rounded-[var(--radius-md)] border-[var(--status-error)]/45 text-[var(--status-error)] hover:bg-[var(--status-error)]/10 active:scale-[0.98]'
          : 'aevyra-glass-surface rounded-[var(--radius-md)] text-[var(--text-primary)] hover:border-[var(--glass-border-strong)] active:scale-[0.98]';

  const isDisabled = disabled || loading;

  return (
    <button
      {...rest}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap shrink-0 transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-transparent ${
        isDisabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:-translate-y-px'
      } ${fullWidth ? 'w-full' : ''} ${sizeClass} ${variantClass} ${className}`}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}

export const GLASS_INPUT_CLASS =
  'w-full px-3.5 py-2.5 rounded-[var(--radius-md)] bg-[var(--glass-light)] border border-[var(--glass-border)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--focus-ring)]/30 transition-all duration-150';

export interface GlassInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leadingIcon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
}

export function GlassInput({
  label,
  hint,
  error,
  leadingIcon,
  trailingIcon,
  id,
  className = '',
  ...rest
}: GlassInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const helperId = hint || error ? `${inputId}-helper` : undefined;

  const field = (
    <div className="relative flex items-center">
      {leadingIcon && (
        <span
          className="pointer-events-none absolute left-3 text-[var(--text-muted)] flex items-center"
          aria-hidden="true"
        >
          {leadingIcon}
        </span>
      )}
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={helperId}
        {...rest}
        className={`${GLASS_INPUT_CLASS} ${leadingIcon ? 'pl-9' : ''} ${
          trailingIcon ? 'pr-9' : ''
        } ${error ? 'border-[var(--semantic-error)] focus:border-[var(--semantic-error)]' : ''} ${className}`}
      />
      {trailingIcon && (
        <span className="absolute right-3 text-[var(--text-muted)] flex items-center">
          {trailingIcon}
        </span>
      )}
    </div>
  );

  if (!label && !hint && !error) {
    return field;
  }

  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="text-xs font-semibold text-[var(--text-secondary)] block">
          {label}
        </label>
      )}
      {field}
      {error ? (
        <p id={helperId} role="alert" className="text-xs text-red-600 dark:text-red-300">
          {error}
        </p>
      ) : hint ? (
        <p id={helperId} className="text-xs text-[var(--text-muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export type GlassBadgeVariant = 'neutral' | 'accent' | 'success' | 'warning' | 'error' | 'outline';

export interface GlassBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: GlassBadgeVariant;
  size?: 'sm' | 'md';
  icon?: React.ReactNode;
}

const BADGE_VARIANT_CLASSES: Record<GlassBadgeVariant, string> = {
  neutral:
    'bg-[var(--glass-light)] border border-[var(--glass-border-subtle)] text-[var(--text-secondary)]',
  accent:
    'bg-[var(--sidebar-active-bg)] border border-[var(--sidebar-active-border)] text-[var(--accent-text)]',
  success:
    'bg-[var(--status-success)]/14 border border-[var(--status-success)]/35 text-[var(--status-success)]',
  warning:
    'bg-[var(--status-warning)]/14 border border-[var(--status-warning)]/35 text-[var(--status-warning)]',
  error:
    'bg-[var(--status-error)]/14 border border-[var(--status-error)]/35 text-[var(--status-error)]',
  outline:
    'bg-transparent border border-[var(--glass-border)] text-[var(--text-primary)]',
};

export function GlassBadge({
  variant = 'neutral',
  size = 'sm',
  icon,
  className = '',
  children,
  ...rest
}: GlassBadgeProps) {
  const sizeClass =
    size === 'md' ? 'px-2.5 py-1 text-xs gap-1.5' : 'px-2 py-0.5 text-[11px] gap-1';

  return (
    <span
      {...rest}
      className={`inline-flex items-center font-medium leading-none rounded-[var(--radius-sm)] whitespace-nowrap shrink-0 transition-colors duration-150 ${sizeClass} ${BADGE_VARIANT_CLASSES[variant]} ${className}`}
    >
      {icon && (
        <span className="inline-flex items-center shrink-0" aria-hidden="true">
          {icon}
        </span>
      )}
      <span>{children}</span>
    </span>
  );
}

export interface GlassTabItem<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
}

export function GlassTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel = 'Filter options',
  className = '',
}: {
  items: Array<GlassTabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  const {isReduced} = useMotionTier();
  const tabGroupId = useId();
  const isFullWidth = className.includes('w-full');
  const isScrollable = items.length > 2 && !className.includes('grid');
  return (
    <div
      className={`${
        isFullWidth ? 'block w-full' : 'inline-block max-w-full'
      } overflow-hidden rounded-full aevyra-glass-surface`}
    >
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={`flex items-center gap-1 p-1.5 ${
          isScrollable
            ? 'overflow-x-auto aevyra-no-scrollbar aevyra-scroll-fade pr-5 lg:pr-1.5'
            : ''
        } ${className}`}
      >
        {items.map((item) => {
          const active = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(item.id)}
              className={`relative inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer active:scale-[0.97] ${
                active
                  ? 'text-[var(--text-on-gold)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--glass-light)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={isReduced ? undefined : `glassTab-${tabGroupId}`}
                  transition={isReduced ? {duration: 0} : MOTION_SPRING.tabIndicator}
                  className="absolute inset-0 rounded-full aevyra-gold-btn"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                {item.icon}
                <span>{item.label}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function GlassNavigation({
  children,
  className = '',
  goldBorder = false,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & {goldBorder?: boolean}) {
  return (
    <div
      {...rest}
      className={`rounded-[var(--radius-glass)] ${
        goldBorder ? 'aevyra-glass-gold' : 'aevyra-glass'
      } ${className}`}
    >
      {children}
    </div>
  );
}

export interface GlassDropdownProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  align?: 'left' | 'right';
}

export function GlassDropdown({
  open,
  onClose,
  children,
  className = '',
  align,
}: GlassDropdownProps) {
  const {isReduced, transition} = useMotionTier();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const alignClass = align === 'left' ? 'left-0' : align === 'right' ? 'right-0' : '';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          role="menu"
          initial={isReduced ? false : {opacity: 0, y: -6, scale: 0.97}}
          animate={{opacity: 1, y: 0, scale: 1}}
          exit={isReduced ? undefined : {opacity: 0, y: -4, scale: 0.98}}
          transition={transition('micro')}
          className={`rounded-[var(--radius-glass)] aevyra-glass-strong border-[var(--glass-gold-border)] text-[var(--text-primary)] z-50 ${alignClass} ${className}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export interface GlassTooltipProps {
  label: string;
  side?: 'right' | 'left' | 'top' | 'bottom';
  enabled?: boolean;
  fullWidth?: boolean;
  children: React.ReactNode;
}

export function GlassTooltip({
  label,
  side = 'right',
  enabled = true,
  fullWidth = true,
  children,
}: GlassTooltipProps) {
  const [visible, setVisible] = useState(false);
  const [position, setPosition] = useState<{left: number; top: number; transform: string} | null>(null);
  const tooltipId = useId();
  const triggerRef = useRef<HTMLDivElement>(null);
  const {isReduced, transition} = useMotionTier();

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVisible(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [visible]);

  useLayoutEffect(() => {
    if (!visible || !triggerRef.current || typeof window === 'undefined') return;

    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;

      if (side === 'top') {
        setPosition({left: rect.left + rect.width / 2, top: rect.top - 8, transform: 'translate(-50%, -100%)'});
      } else if (side === 'bottom') {
        setPosition({left: rect.left + rect.width / 2, top: rect.bottom + 8, transform: 'translateX(-50%)'});
      } else if (side === 'left') {
        setPosition({left: rect.left - 12, top: rect.top + rect.height / 2, transform: 'translate(-100%, -50%)'});
      } else {
        setPosition({left: rect.right + 12, top: rect.top + rect.height / 2, transform: 'translateY(-50%)'});
      }
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [side, visible]);

  if (!enabled) return <>{children}</>;

  return (
    <div
      ref={triggerRef}
      className={`relative inline-flex ${fullWidth ? 'w-full' : ''}`}
      aria-describedby={visible ? tooltipId : undefined}
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
    >
      {children}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {visible && position && (
              <motion.span
                id={tooltipId}
                role="tooltip"
                initial={isReduced ? false : {opacity: 0, scale: 0.95}}
                animate={{opacity: 1, scale: 1}}
                exit={isReduced ? undefined : {opacity: 0, scale: 0.96}}
                transition={transition('micro')}
                style={{left: position.left, top: position.top, transform: position.transform}}
                className="pointer-events-none fixed z-[999] max-w-[calc(100vw-16px)] whitespace-nowrap rounded-[var(--radius-md)] aevyra-glass-strong border border-[var(--glass-border-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] shadow-xl"
              >
                {label}
              </motion.span>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}

export interface GlassModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  sheetOnMobile?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const MODAL_SIZE_CLASSES: Record<NonNullable<GlassModalProps['size']>, string> = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-xl',
  lg: 'sm:max-w-3xl',
  xl: 'sm:max-w-5xl',
};

export function GlassModal({
  open,
  onClose,
  title,
  subtitle,
  children,
  sheetOnMobile = true,
  size = 'md',
}: GlassModalProps) {
  const {isReduced} = useMotionTier();
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          variants={isReduced ? undefined : modalBackdrop}
          initial={isReduced ? false : 'hidden'}
          animate="visible"
          exit={isReduced ? undefined : 'exit'}
          className={`fixed inset-0 z-[95] bg-slate-950/60 dark:bg-slate-950/72 backdrop-blur-md flex ${
            sheetOnMobile
              ? 'items-end sm:items-center justify-center sm:p-4'
              : 'items-center justify-center p-4'
          }`}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? titleId : undefined}
        >
          <motion.div
            variants={isReduced ? undefined : modalContent}
            initial={isReduced ? false : 'hidden'}
            animate="visible"
            exit={isReduced ? undefined : 'exit'}
            className={`w-full ${
              sheetOnMobile
                ? `max-h-[90vh] rounded-t-3xl sm:rounded-[var(--radius-xl)] ${MODAL_SIZE_CLASSES[size]}`
                : `max-h-[90vh] rounded-[var(--radius-xl)] ${MODAL_SIZE_CLASSES[size]}`
            } overflow-y-auto aevyra-glass-strong aevyra-card-glow border border-[var(--glass-gold-border)] shadow-2xl text-[var(--text-primary)] p-5 sm:p-6 space-y-4`}
            onClick={(e) => e.stopPropagation()}
          >
            {sheetOnMobile && (
              <div className="sm:hidden w-10 h-1.5 rounded-full bg-[var(--glass-border-strong)] mx-auto" />
            )}
            {(title || subtitle) && (
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--glass-border-subtle)]">
                <div className="min-w-0 space-y-0.5">
                  {subtitle && (
                    <p className="text-xs font-medium text-[var(--accent-text)] truncate">
                      {subtitle}
                    </p>
                  )}
                  {title && (
                    <h2 id={titleId} className="font-display text-xl sm:text-2xl font-semibold">
                      {title}
                    </h2>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] transition-colors cursor-pointer shrink-0"
                  aria-label="Close panel"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function GlassFeatureTile({
  icon,
  title,
  description,
  className = '',
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  className?: string;
}) {
  return (
    <div
      className={`rounded-[var(--radius-glass)] aevyra-glass-surface aevyra-card-glow p-4 hover:-translate-y-0.5 space-y-2 h-full ${className}`}
    >
      <div className="w-9 h-9 rounded-[var(--radius-md)] aevyra-glass-inner border border-[var(--glass-border-strong)] shadow-[0_0_16px_-4px_var(--card-glow)] flex items-center justify-center text-[var(--accent-text)]">
        {icon}
      </div>
      <div className="space-y-0.5">
        <p className="text-sm font-semibold text-[var(--text-primary)]">{title}</p>
        <p className="text-xs text-[var(--text-muted)] leading-snug">{description}</p>
      </div>
    </div>
  );
}

export function GlassSkeleton({className = 'h-32 w-full'}: {className?: string}) {
  const {isReduced} = useMotionTier();
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el || isReduced || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]) setInView(entries[0].isIntersecting);
      },
      {rootMargin: '80px'},
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isReduced]);

  return (
    <div
      ref={ref}
      className={`rounded-[var(--radius-glass)] aevyra-shimmer border border-[var(--glass-border-subtle)] ${
        !inView || isReduced ? 'aevyra-shimmer-paused' : ''
      } ${className}`}
      aria-hidden="true"
    />
  );
}

export function GlassEmptyState({
  icon,
  title,
  description,
  action,
  className = '',
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-[var(--radius-glass)] aevyra-glass-surface aevyra-card-glow p-8 sm:p-10 text-center space-y-4 ${className}`}
    >
      {icon && (
        <div className="w-12 h-12 mx-auto rounded-2xl aevyra-glass-inner border border-[var(--glass-border-strong)] flex items-center justify-center text-[var(--accent-text)]">
          {icon}
        </div>
      )}
      <div className="space-y-1.5 max-w-md mx-auto">
        <h3 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{title}</h3>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
          {description}
        </p>
      </div>
      {action && <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">{action}</div>}
    </div>
  );
}

export function AnimatedCounter({
  value,
  prefix = '',
  suffix = '',
  formatIndian = false,
  className = '',
}: {
  value: number;
  prefix?: string;
  suffix?: string;
  formatIndian?: boolean;
  className?: string;
}) {
  const safeValue = Number.isFinite(value) ? value : 0;
  const {isReduced, isLightweight} = useMotionTier();
  const [displayValue, setDisplayValue] = useState(safeValue);
  const previousRef = useRef(safeValue);

  useEffect(() => {
    if (isReduced) {
      setDisplayValue(safeValue);
      previousRef.current = safeValue;
      return;
    }

    const from = previousRef.current;
    const to = safeValue;
    if (from === to) {
      setDisplayValue(to);
      return;
    }

    let rafId = 0;
    const duration = isLightweight ? 280 : 480;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(from + (to - from) * eased);
      previousRef.current = next;
      setDisplayValue(next);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        previousRef.current = to;
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [safeValue, isReduced, isLightweight]);

  const safeDisplay = Number.isFinite(displayValue) ? displayValue : 0;
  const isNegative = safeDisplay < 0;
  const absDisplay = Math.abs(safeDisplay);
  const formatted = formatIndian
    ? absDisplay.toLocaleString('en-IN')
    : absDisplay.toLocaleString();

  return (
    <span className={`font-mono-tabular ${className}`}>
      {isNegative ? '-' : ''}
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

export function GlassStaggerContainer({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const {isReduced, isLightweight} = useMotionTier();
  if (isReduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={
        isLightweight
          ? {
              hidden: {},
              visible: {transition: {staggerChildren: 0.03}},
            }
          : staggerContainer
      }
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function GlassStaggerItem({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const {isReduced, isLightweight} = useMotionTier();
  if (isReduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      variants={
        isLightweight
          ? {
              hidden: {opacity: 0, y: 6},
              visible: {
                opacity: 1,
                y: 0,
                transition: {duration: 0.24, ease: MOTION_EASE.outExpo},
              },
            }
          : staggerItem
      }
      className={className}
    >
      {children}
    </motion.div>
  );
}

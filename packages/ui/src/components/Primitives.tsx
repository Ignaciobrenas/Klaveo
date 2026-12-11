// Controles base de formulario: Button, Input, Textarea, Select, Checkbox, Switch, Badge y Banner
import React from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { AlertCircle, AlertTriangle, Check, Info, Loader2 } from "lucide-react";
import { cn } from "../utils.js";

// ---------------------------------------------------------------------------
// Button
// ---------------------------------------------------------------------------
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "compact" | "standard";
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "standard",
      loading = false,
      disabled,
      children,
      type = "button",
      ...props
    },
    ref,
  ) => {
    const variantClasses: Record<NonNullable<ButtonProps["variant"]>, string> = {
      primary:
        "bg-primary text-[#FFFFFF] hover:bg-primary-hover border border-accent/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:shadow-[var(--shadow-glow-primary)]",
      secondary:
        "bg-raised text-text hover:bg-border/60 hover:border-accent/45 border border-border",
      ghost:
        "bg-transparent text-text hover:bg-raised border border-transparent",
      danger:
        "bg-danger/15 text-danger hover:bg-danger/25 border border-danger/40",
    };

    const sizeClasses: Record<NonNullable<ButtonProps["size"]>, string> = {
      compact: "h-8 px-3 text-[13px]",
      standard: "h-10 px-4 text-[14px]",
    };

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={cn(
          "inline-flex items-center justify-center gap-2 rounded-control font-medium transition-all duration-150 ease-out active:scale-[0.98]",
          "disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer select-none",
          variantClasses[variant],
          sizeClasses[size],
          className,
        )}
        {...props}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />}
        {children}
      </button>
    );
  },
);
Button.displayName = "Button";

// ---------------------------------------------------------------------------
// Input y Textarea
// ---------------------------------------------------------------------------
export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  compact?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, hint, error, id, compact = false, ...props }, ref) => {
    const autoId = React.useId();
    const inputId = id ?? autoId;
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-[13px] font-medium text-text">
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? "true" : undefined}
          className={cn(
            "w-full rounded-control bg-bg border border-border px-3 text-text placeholder:text-muted",
            "transition-colors duration-150 hover:border-accent/60 focus:border-accent",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            compact ? "h-8 text-[13px]" : "h-10 text-[14px]",
            error && "border-danger",
            className,
          )}
          {...props}
        />
        {hint && !error && <span className="text-caption">{hint}</span>}
        {error && (
          <span role="alert" className="text-[12px] text-danger">
            {error}
          </span>
        )}
      </div>
    );
  },
);
Input.displayName = "Input";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, error, id, ...props }, ref) => {
    const autoId = React.useId();
    const areaId = id ?? autoId;
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={areaId} className="text-[13px] font-medium text-text">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={areaId}
          className={cn(
            "w-full min-h-[88px] rounded-control bg-bg border border-border px-3 py-2 text-[14px] text-text",
            "placeholder:text-muted transition-colors duration-150 hover:border-accent/60 focus:border-accent",
            error && "border-danger",
            className,
          )}
          {...props}
        />
        {error && (
          <span role="alert" className="text-[12px] text-danger">
            {error}
          </span>
        )}
      </div>
    );
  },
);
Textarea.displayName = "Textarea";

// ---------------------------------------------------------------------------
// Select nativo estilizado accesible
// ---------------------------------------------------------------------------
export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: SelectOption[];
  compact?: boolean;
}

export const Select: React.FC<SelectProps> = ({
  label,
  options,
  compact = false,
  id,
  className,
  ...props
}) => {
  const autoId = React.useId();
  const selectId = id ?? autoId;
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={selectId} className="text-[13px] font-medium text-text">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={cn(
          "rounded-control bg-bg border border-border px-3 text-text",
          "transition-colors duration-150 hover:border-accent/60 focus:border-accent",
          compact ? "h-8 text-[13px]" : "h-10 text-[14px]",
          className,
        )}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Checkbox y Switch (Radix UI)
// ---------------------------------------------------------------------------
export interface CheckboxProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
  id?: string;
}

export const Checkbox: React.FC<CheckboxProps> = ({
  checked,
  onCheckedChange,
  label,
  disabled,
  id,
}) => {
  const autoId = React.useId();
  const boxId = id ?? autoId;
  return (
    <div className="inline-flex items-center gap-2">
      <CheckboxPrimitive.Root
        id={boxId}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(v) => onCheckedChange(v === true)}
        className={cn(
          "flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border border-border bg-bg transition-colors duration-150",
          "data-[state=checked]:bg-primary data-[state=checked]:border-primary text-[#FFFFFF]",
          "disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer",
        )}
      >
        <CheckboxPrimitive.Indicator>
          <Check className="h-3 w-3" strokeWidth={2} />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      {label && (
        <label htmlFor={boxId} className="text-[13px] text-text cursor-pointer select-none">
          {label}
        </label>
      )}
    </div>
  );
};

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
}

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onCheckedChange,
  label,
  description,
  disabled,
}) => {
  const id = React.useId();
  return (
    <div className="flex items-start justify-between gap-4">
      {(label || description) && (
        <div className="flex flex-col">
          {label && (
            <label htmlFor={id} className="text-[14px] font-medium text-text cursor-pointer">
              {label}
            </label>
          )}
          {description && <span className="text-caption">{description}</span>}
        </div>
      )}
      <SwitchPrimitive.Root
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-border bg-bg transition-colors duration-150",
          "data-[state=checked]:bg-primary data-[state=checked]:border-primary",
          "disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer",
        )}
      >
        <SwitchPrimitive.Thumb
          className={cn(
            "block h-4 w-4 rounded-full bg-text transition-transform duration-150 translate-x-1",
            "data-[state=checked]:translate-x-5 data-[state=checked]:bg-[#FFFFFF]",
          )}
        />
      </SwitchPrimitive.Root>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Badge y Banner
// ---------------------------------------------------------------------------
export interface BadgeProps {
  variant?: "neutral" | "primary" | "warning" | "danger" | "info";
  children: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({ variant = "neutral", children, className }) => {
  const styles: Record<NonNullable<BadgeProps["variant"]>, string> = {
    neutral: "bg-raised text-muted border-border",
    primary: "bg-primary/20 text-accent border-primary/40",
    warning: "bg-warning/15 text-warning border-warning/40",
    danger: "bg-danger/15 text-danger border-danger/40",
    info: "bg-info/15 text-info border-info/40",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-pill border px-2.5 py-0.5 text-[12px] font-medium",
        styles[variant],
        className,
      )}
    >
      {children}
    </span>
  );
};

export interface BannerProps {
  variant?: "info" | "warning" | "danger";
  title?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export const Banner: React.FC<BannerProps> = ({
  variant = "info",
  title,
  children,
  action,
  className,
}) => {
  const iconMap = {
    info: <Info className="h-4 w-4 shrink-0 text-info" strokeWidth={1.5} />,
    warning: <AlertTriangle className="h-4 w-4 shrink-0 text-warning" strokeWidth={1.5} />,
    danger: <AlertCircle className="h-4 w-4 shrink-0 text-danger" strokeWidth={1.5} />,
  };
  const borderMap = {
    info: "border-info/40 bg-info/10",
    warning: "border-warning/40 bg-warning/10",
    danger: "border-danger/40 bg-danger/10",
  };

  return (
    <div
      role="status"
      className={cn(
        "flex items-start justify-between gap-3 rounded-panel border px-3.5 py-2.5 text-[13px]",
        borderMap[variant],
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5">{iconMap[variant]}</span>
        <div className="flex flex-col gap-0.5">
          {title && <strong className="font-medium text-text">{title}</strong>}
          <div className="text-text/90">{children}</div>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
};

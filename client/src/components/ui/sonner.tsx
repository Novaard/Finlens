import { useTheme } from "@/contexts/ThemeContext";
import { Toaster as Sonner, type ToasterProps } from "sonner";

/**
 * Toasts follow FinLens's own theme rather than `next-themes`, which the
 * scaffold pointed at but which this app never provides — it always resolved to
 * "system", so toasts could contradict the selected palette.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const { appearance } = useTheme();

  return (
    <Sonner
      theme={appearance}
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };

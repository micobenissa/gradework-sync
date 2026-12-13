import * as React from "react"
import { cn } from "@/lib/utils"

const Switch = React.forwardRef(({ className, checked, onCheckedChange, children, useGray = false, ...props }, ref) => {
  const handleChange = (e) => {
    if (onCheckedChange) {
      onCheckedChange(e.target.checked)
    }
  }

  return (
    <label className={cn("inline-flex items-center gap-2 cursor-pointer", className)}>
      <input
        type="checkbox"
        ref={ref}
        checked={checked}
        onChange={handleChange}
        className="sr-only"
        {...props}
      />
      <div className={cn(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors",
        "focus-within:outline-none focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background",
        "disabled:cursor-not-allowed disabled:opacity-50",
        checked 
          ? (useGray ? "bg-slate-600 dark:bg-slate-500" : "bg-green-600 dark:bg-green-500")
          : "bg-gray-300 dark:bg-gray-700"
      )}>
        <span className={cn(
          "pointer-events-none block h-5 w-5 rounded-full bg-white shadow-lg ring-0 transition-transform",
          "translate-x-0.5",
          checked ? "translate-x-5" : "translate-x-0"
        )} />
      </div>
      {children && <span className="text-sm text-foreground">{children}</span>}
    </label>
  )
})
Switch.displayName = "Switch"

export { Switch }


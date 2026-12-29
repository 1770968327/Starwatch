import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useMemo,
  type ComponentProps,
  type ReactNode,
  type KeyboardEvent,
  type CSSProperties
} from 'react'
import { MotionConfigContext } from 'motion/react'
import { useMarker } from './effects'
import { toast, Toaster } from 'sonner'
import { Check, ChevronDown, Eye, EyeOff, LoaderCircle, X } from 'lucide-react'
import { Button as Action } from './components/ui/button'
import { Input as TextField } from './components/ui/input'
import { Slider as Track } from './components/ui/slider'
import { Switch as Toggle } from './components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from './components/ui/tabs'
import { Select as Pick, SelectTrigger, SelectContent, SelectItem, SelectValue } from './components/ui/select'
import { Command, CommandInput, CommandList, CommandItem, CommandEmpty } from './components/ui/command'
import { Tooltip as Tip, TooltipContent, TooltipTrigger, TooltipProvider } from './components/ui/tooltip'
import { Popover as Float, PopoverContent, PopoverTrigger } from './components/ui/popover'
import { Dialog, DialogContent, DialogTitle, DialogHeader, DialogFooter } from './components/ui/dialog'
import { cn } from './lib/utils'

type ActionProps = Omit<ComponentProps<typeof Action>, 'size'> & {
  size?: 'small' | 'default'
  icon?: ReactNode
  danger?: boolean
  loading?: boolean
}
export function Button({
  variant = 'outline',
  size,
  icon,
  loading,
  danger,
  disabled,
  children,
  className,
  type = 'button',
  ...props
}: ActionProps) {
  return (
    <Action
      {...props}
      type={type}
      variant={danger && variant === 'default' ? 'destructive' : variant}
      size={size === 'small' ? 'xs' : 'sm'}
      disabled={disabled || (loading && type === 'submit')}
      aria-disabled={loading || props['aria-disabled']}
      aria-busy={loading || props['aria-busy']}
      onClick={
        loading
          ? (event) => {
              // Keep keyboard focus on an in-progress action, without re-submitting.
              event.preventDefault()
              event.stopPropagation()
            }
          : props.onClick
      }
      className={cn(
        'sw-button text-[.8125rem] font-medium shadow-none',
        !children && 'aspect-square px-0! ',
        danger && variant !== 'default' && 'text-destructive hover:text-destructive',
        className
      )}
    >
      {loading ? <LoaderCircle size={15} className="animate-spin" aria-hidden /> : icon}
      {children}
    </Action>
  )
}
export function Tooltip({
  title,
  children,
  placement = 'top'
}: {
  title: ReactNode
  children: ReactNode
  placement?: 'top' | 'right'
}) {
  if (!title) return <>{children}</>
  return (
    <Tip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={placement} sideOffset={6} className="max-w-72 leading-relaxed shadow-sm">
        {title}
      </TooltipContent>
    </Tip>
  )
}
export function Switch({
  checked,
  onChange,
  size,
  disabled,
  ...rest
}: {
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  size?: 'small'
  'aria-label'?: string
}) {
  return (
    <Toggle
      {...rest}
      checked={checked}
      onCheckedChange={onChange}
      size={size ? 'sm' : 'default'}
      disabled={disabled}
    />
  )
}
export function Slider({
  value,
  onChange,
  onChangeComplete,
  ...props
}: {
  className?: string
  value: number
  min: number
  max: number
  onChange: (v: number) => void
  onChangeComplete: (v: number) => void
}) {
  return (
    <Track
      {...props}
      aria-label="重要快讯阈值"
      value={[value]}
      onValueChange={(a) => onChange(a[0])}
      onValueCommit={(a) => onChangeComplete(a[0])}
    />
  )
}
type FieldProps = ComponentProps<'input'> & {
  onPressEnter?: (e: KeyboardEvent<HTMLInputElement>) => void
  suffix?: ReactNode
  status?: 'error'
}
export function Input({ suffix, onPressEnter, onKeyDown, status, className, ...props }: FieldProps) {
  const field = (
    <TextField
      {...props}
      aria-invalid={props['aria-invalid'] || !!status}
      className={cn('h-8 text-[.8125rem] md:text-[.8125rem] shadow-none', suffix && 'pr-16', className)}
      onKeyDown={(e) => {
        onKeyDown?.(e)
        if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.defaultPrevented) onPressEnter?.(e)
      }}
    />
  )
  return suffix ? (
    <span className="input-wrap">
      {field}
      <span className="input-suffix">{suffix}</span>
    </span>
  ) : (
    field
  )
}
export function PasswordInput(props: FieldProps) {
  const [visible, set] = useState(false)
  return (
    <div className="input-wrap">
      <Input
        {...props}
        type={visible ? 'text' : 'password'}
        className={cn('pr-10', props.className)}
        aria-label={props['aria-label'] || '凭据'}
        spellCheck={false}
      />
      <button
        type="button"
        className="input-eye"
        disabled={props.disabled}
        onClick={() => set((v) => !v)}
        aria-label={visible ? '隐藏凭据' : '显示凭据'}
      >
        {visible ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  )
}
type Option<T> = { value: T; label: ReactNode; icon?: ReactNode; disabled?: boolean }
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size,
  'aria-label': label
}: {
  value: T
  options: readonly (T | Option<T>)[]
  onChange: (v: T) => void
  size?: 'small'
  'aria-label'?: string
}) {
  const marker = useMarker(value, useContext(MotionConfigContext).reducedMotion !== 'always')
  return (
    <Tabs className="segment" value={value} onValueChange={(v) => onChange(v as T)}>
      <TabsList
        aria-label={label || '切换选项'}
        className={cn('min-w-0 gap-0.5 px-[3px] py-[3px] rounded-lg', size ? 'h-7' : 'h-8')}
      >
        {options.map((o) => {
          const item: Option<T> = typeof o === 'string' ? { value: o, label: o } : o
          return (
            <TabsTrigger
              key={item.value}
              value={item.value}
              disabled={item.disabled}
              className={cn(
                'relative isolate h-full gap-1.5 border-0 rounded-[5px] text-sub py-0 px-2.5 text-[.8125rem] data-[state=active]:bg-transparent! data-[state=active]:shadow-none!',
                size && 'text-xs px-2'
              )}
            >
              {value === item.value && <span ref={marker.ref} aria-hidden className="segment-thumb" />}
              {item.icon}
              {item.label}
            </TabsTrigger>
          )
        })}
      </TabsList>
    </Tabs>
  )
}
export function Popover({
  content,
  open,
  onOpenChange,
  children
}: {
  content: ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}) {
  return (
    <Float open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        collisionPadding={12}
        className="w-[288px] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto rounded-xl shadow-lg"
      >
        {content}
      </PopoverContent>
    </Float>
  )
}

type PickBase = {
  'aria-label'?: string
  placeholder?: string
  className?: string
  disabled?: boolean
  style?: CSSProperties
  prefix?: ReactNode
  popupMatchSelectWidth?: number
  notFoundContent?: string
  loading?: boolean
  showSearch?: boolean
  size?: 'small'
  variant?: 'borderless'
}
type PickProps<T extends string | number> = PickBase & {
  mode?: undefined
  value?: T | null
  options: readonly Option<T>[]
  onChange: (v: T) => void
  optionRender?: (o: Option<T>) => ReactNode
}
type MultiProps = PickBase & {
  mode: 'multiple'
  value: string[]
  options: readonly Option<string>[]
  onChange: (v: string[]) => void
  optionRender?: never
}
export function Select(props: MultiProps): ReactNode
export function Select<T extends string | number>(props: PickProps<T>): ReactNode
export function Select<T extends string | number>(props: PickProps<T> | MultiProps) {
  const { value, options, className, disabled, prefix, style, size, placeholder, loading } = props
  const [open, setOpen] = useState(false)
  const multi = props.mode === 'multiple'
  const active = (v: string | number) => (multi ? props.value.includes(String(v)) : props.value === v)
  const chosen = options.filter((o) => active(o.value))
  const label = props['aria-label'] || placeholder
  const width = props.popupMatchSelectWidth
  const slot = cn(
    'sw-select h-8 min-w-0 max-w-full text-[.8125rem] shadow-none',
    props.variant === 'borderless' && 'border-transparent bg-transparent',
    className
  )
  const optionKey = (v: string | number) => 'v-' + v
  if (!props.showSearch && !multi) {
    const inner = value === null || value === undefined ? '' : optionKey(value as T)
    return (
      <Pick
        value={inner}
        onValueChange={(k) => {
          const o = props.options.find((x) => optionKey(x.value) === k)
          if (o) props.onChange(o.value)
        }}
        disabled={disabled}
      >
        <SelectTrigger
          aria-label={label}
          aria-busy={loading}
          size={size ? 'sm' : 'default'}
          className={slot}
          style={style}
        >
          {prefix}
          <SelectValue placeholder={placeholder}>{chosen[0]?.label}</SelectValue>
        </SelectTrigger>
        <SelectContent
          sideOffset={5}
          position="popper"
          align="start"
          collisionPadding={9}
          className="sw-options"
          style={{ minWidth: width }}
        >
          {props.options.map((o) => (
            <SelectItem
              value={optionKey(o.value)}
              key={o.value}
              disabled={o.disabled}
              title={String(o.label)}
              className="text-[.8125rem]"
            >
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Pick>
    )
  }
  return (
    <Float open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <Action
          type="button"
          role="combobox"
          variant="outline"
          aria-expanded={open}
          aria-busy={loading}
          aria-label={label}
          style={style}
          disabled={disabled}
          className={cn('justify-start gap-1.5 font-normal px-2', slot)}
        >
          {prefix}
          <span
            className={cn('min-w-0 flex-1 truncate text-left', !chosen.length && 'text-muted-foreground')}
          >
            {chosen[0]?.label ?? placeholder}
          </span>
          {multi && chosen.length > 1 && <b className="text-xs">+{chosen.length - 1}</b>}
          {loading ? (
            <LoaderCircle className="animate-spin" />
          ) : (
            <ChevronDown className="text-muted-foreground" size={14} />
          )}
        </Action>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={5}
        collisionPadding={8}
        className="sw-options p-0 overflow-hidden"
        style={{ width: width || 'max(220px, var(--radix-popover-trigger-width))' }}
      >
        <Command loop>
          <CommandInput autoFocus aria-label={label || '查找选项'} placeholder="搜索选项…" />
          <CommandList className="max-h-[min(294px,calc(var(--radix-popover-content-available-height)-52px))] p-1">
            <CommandEmpty>{props.notFoundContent || '没有匹配的选项'}</CommandEmpty>
            {multi && !!props.value.length && (
              <CommandItem onSelect={() => props.onChange([])} value="清空选择">
                <X size={14} />
                清空选择
              </CommandItem>
            )}
            {options.map((o) => (
              <CommandItem
                key={o.value}
                disabled={o.disabled}
                value={String(o.value) + ' ' + String(o.label)}
                title={String(o.label)}
                onSelect={() => {
                  if (props.mode === 'multiple') {
                    const v = String(o.value)
                    props.onChange(active(v) ? props.value.filter((x) => x !== v) : [...props.value, v])
                  } else {
                    props.onChange(o.value as T)
                    setOpen(false)
                  }
                }}
                className="text-[.8125rem]"
              >
                {props.optionRender ? (
                  props.optionRender(o as Option<T>)
                ) : (
                  <span className="truncate">{o.label}</span>
                )}
                <Check size={14} className={cn('ml-auto text-primary', !active(o.value) && 'invisible')} />
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Float>
  )
}

type SheetProps = {
  open: boolean
  title: ReactNode
  className?: string
  children: ReactNode
  footer?: ReactNode
  width?: number
  onCancel: () => void
  onOk?: () => unknown
  okText?: ReactNode
  cancelText?: ReactNode
  confirmLoading?: boolean
  mask?: { closable?: boolean }
  keyboard?: boolean
  okButtonProps?: { disabled?: boolean; danger?: boolean }
}
// Controlled dialogs have no DialogTrigger. A second dialog may already be
// open by the time the first one's exit animation finishes.
export function restoreFocus(event: Event, target: HTMLElement | null) {
  event.preventDefault()
  if (!target?.isConnected || target.closest('[inert]') || target.matches(':disabled')) return
  if (
    document.activeElement !== document.body &&
    !(event.currentTarget as HTMLElement).contains(document.activeElement)
  )
    return
  target.focus({ preventScroll: true })
}

export function Modal({
  open,
  title,
  className,
  children,
  footer,
  width = 464,
  onCancel,
  onOk,
  okText = '确定',
  cancelText = '取消',
  confirmLoading,
  mask,
  keyboard = true,
  okButtonProps
}: SheetProps) {
  const cancel = useRef(onCancel)
  const returnFocus = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    cancel.current = onCancel
  }, [onCancel])
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !confirmLoading) cancel.current()
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className={cn('sw-dialog flex flex-col gap-0 p-0 overflow-hidden sm:max-w-none', className)}
        style={{ width: 'min(' + width + 'px, calc(100vw - 48px))' }}
        showCloseButton={keyboard && !confirmLoading}
        onOpenAutoFocus={(e) => {
          // These controlled dialogs don't have a Radix DialogTrigger.
          returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
          const first = (e.currentTarget as HTMLElement).querySelector<HTMLElement>(
            ':is([data-safe-focus=true], [autofocus], input:not([type="hidden"])):not(:disabled)'
          )
          if (first) {
            e.preventDefault()
            first.focus()
          }
        }}
        onCloseAutoFocus={(e) => {
          restoreFocus(e, returnFocus.current)
          returnFocus.current = null
        }}
        onEscapeKeyDown={(e) => {
          if (!keyboard || confirmLoading) e.preventDefault()
        }}
        onInteractOutside={(e) => {
          if (mask?.closable === false || confirmLoading) e.preventDefault()
        }}
      >
        <DialogHeader className="dialog-heading text-left">
          <DialogTitle asChild>
            <div className="dialog-title">{title}</div>
          </DialogTitle>
        </DialogHeader>
        <div className="dialog-body">{children}</div>
        {footer !== null && (
          <DialogFooter className="dialog-actions">
            {footer ?? (
              <>
                <Button disabled={!!confirmLoading} onClick={onCancel}>
                  {cancelText}
                </Button>
                <Button
                  data-safe-focus={keyboard === false && !okButtonProps?.danger}
                  variant={okButtonProps?.danger ? 'destructive' : 'default'}
                  disabled={okButtonProps?.disabled}
                  loading={confirmLoading}
                  onClick={() => void onOk?.()}
                >
                  {okText}
                </Button>
              </>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
type Confirmation = Pick<
  SheetProps,
  'title' | 'onOk' | 'okText' | 'cancelText' | 'keyboard' | 'mask' | 'okButtonProps'
> & { content: ReactNode; onCancel?: () => void }
const Dialogs = createContext<{ confirm: (prompt: Confirmation) => void }>({ confirm: () => {} })
export const useDialogs = () => useContext(Dialogs)
export const inform = (text: string, kind: 'success' | 'info' | 'error' = 'success') => {
  toast[kind](text, { duration: kind === 'error' ? 4500 : 2300 })
}
export function Controls({ children, dark }: { children: ReactNode; dark: boolean }) {
  const [request, set] = useState<Confirmation | null>(null),
    [busy, setBusy] = useState(false)
  const actions = useMemo(() => ({ confirm: (prompt: Confirmation) => set(prompt) }), [])
  async function accept() {
    if (!request || busy) return
    setBusy(true)
    try {
      await request.onOk?.()
      set(null)
    } catch {
      inform('操作未完成，请稍后重试', 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialogs.Provider value={actions}>
      <TooltipProvider delayDuration={380} skipDelayDuration={100}>
        {children}
        {request && (
          <Modal
            {...request}
            open
            className="confirm-dialog"
            width={396}
            onCancel={() => {
              set(null)
              request.onCancel?.()
            }}
            onOk={accept}
            confirmLoading={busy}
          >
            <p className="text-muted-foreground leading-relaxed">{request.content}</p>
          </Modal>
        )}
        <Toaster
          theme={dark ? 'dark' : 'light'}
          position="bottom-center"
          containerAriaLabel="操作提示"
          offset={20}
          gap={10}
          visibleToasts={2}
          toastOptions={{ className: 'sw-toast' }}
        />
      </TooltipProvider>
    </Dialogs.Provider>
  )
}

// shadcn/ui · new-york-v4 · MIT · assets/legal/shadcn.txt
import { cn } from '../../lib/utils'

function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div data-slot="skeleton" className={cn('animate-pulse rounded-md bg-accent', className)} {...props} />
  )
}

export { Skeleton }

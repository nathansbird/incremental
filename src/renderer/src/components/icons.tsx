import type { ReactNode } from 'react'

function Icon({ children, size = 15 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  )
}

export const CheckIcon = () => (
  <Icon>
    <path d="M3.5 8.5l3 3 6-7" />
  </Icon>
)

export const CircleIcon = () => (
  <Icon>
    <circle cx="8" cy="8" r="5.25" />
  </Icon>
)

export const FocusIcon = () => (
  <Icon>
    <circle cx="8" cy="8" r="5.25" />
    <circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none" />
  </Icon>
)

export const PencilIcon = () => (
  <Icon>
    <path d="M10.5 2.5l3 3L6 13l-3.5.5L3 10z" />
  </Icon>
)

export const TrashIcon = () => (
  <Icon>
    <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" />
  </Icon>
)

export const RestoreIcon = () => (
  <Icon>
    <path d="M6 4L3.5 6.5 6 9M3.5 6.5h6a3 3 0 0 1 0 6H6.5" />
  </Icon>
)

export const CloseIcon = () => (
  <Icon>
    <path d="M4 4l8 8M12 4l-8 8" />
  </Icon>
)

export const PlusIcon = () => (
  <Icon>
    <path d="M8 3.5v9M3.5 8h9" />
  </Icon>
)

export const ChevronDownIcon = () => (
  <Icon size={12}>
    <path d="M4 6.5l4 4 4-4" />
  </Icon>
)

export const MicIcon = () => (
  <Icon>
    <rect x="6" y="2" width="4" height="7.5" rx="2" />
    <path d="M3.75 7.5a4.25 4.25 0 0 0 8.5 0M8 11.75V14" />
  </Icon>
)

export const ChevronLeftIcon = () => (
  <Icon>
    <path d="M10 3.5L5.5 8l4.5 4.5" />
  </Icon>
)

export const ChevronRightIcon = () => (
  <Icon>
    <path d="M6 3.5l4.5 4.5L6 12.5" />
  </Icon>
)

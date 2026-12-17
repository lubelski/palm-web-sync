/**
 * Simple icons drawn for this app. They suggest the era's organizer icons
 * without copying any.
 */
import {JSX} from 'preact';

type P = {size?: number; class?: string};
const svg = (size: number, cls: string | undefined, children: JSX.Element | JSX.Element[]) => (
  <svg class={cls} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    {children}
  </svg>
);

export const CalendarIcon = ({size = 28, class: c}: P) =>
  svg(size, c, [
    <rect x="4" y="6" width="24" height="22" fill="#fff" stroke="#555" stroke-width="1.5" />,
    <rect x="4" y="6" width="24" height="6" fill="#c33" />,
    <path d="M9 17h4M15 17h4M21 17h2M9 22h4M15 22h4" stroke="#555" stroke-width="2" />,
  ]);

export const AddressIcon = ({size = 28, class: c}: P) =>
  svg(size, c, [
    <rect x="3" y="7" width="26" height="19" fill="#f4ecd2" stroke="#555" stroke-width="1.5" />,
    <circle cx="11" cy="14" r="3" fill="#777" />,
    <path d="M6 22c1-3 9-3 10 0" fill="#777" />,
    <path d="M18 13h8M18 17h8M18 21h6" stroke="#555" stroke-width="1.5" />,
  ]);

export const ToDoIcon = ({size = 28, class: c}: P) =>
  svg(size, c, [
    <rect x="6" y="3" width="20" height="26" fill="#fff" stroke="#333" stroke-width="1.5" />,
    <path d="M9 9l2 2 3-4M9 17l2 2 3-4" stroke="#1a7f2e" stroke-width="2" fill="none" />,
    <path d="M17 10h6M17 18h6M10 24h13" stroke="#333" stroke-width="1.5" />,
  ]);

export const MemoIcon = ({size = 28, class: c}: P) =>
  svg(size, c, [
    <path d="M6 3h20v20l-6 6H6z" fill="#f6e27a" stroke="#555" stroke-width="1.5" />,
    <path d="M10 10h12M10 14h12M10 18h8" stroke="#7a6a20" stroke-width="1.5" />,
  ]);

export const InstallIcon = ({size = 28, class: c}: P) =>
  svg(size, c, [
    <path d="M5 13l11-5 11 5v12l-11 5-11-5z" fill="#d8a565" stroke="#6b4a22" stroke-width="1.5" />,
    <path d="M5 13l11 5 11-5M16 18v12" stroke="#6b4a22" stroke-width="1.5" fill="none" />,
    <path d="M16 1v9M12.5 6.5L16 10l3.5-3.5" stroke="#0f8a8a" stroke-width="2.2" fill="none" />,
  ]);

export const BackupsIcon = ({size = 28, class: c}: P) =>
  svg(size, c, [
    <rect x="4" y="4" width="24" height="24" rx="2" fill="#666" stroke="#333" stroke-width="1.5" />,
    <circle cx="16" cy="16" r="8" fill="#eee" stroke="#333" stroke-width="1.5" />,
    <path d="M16 11v5l3 3" stroke="#333" stroke-width="1.8" fill="none" />,
  ]);

export const LogIcon = ({size = 28, class: c}: P) =>
  svg(size, c, [
    <rect x="7" y="3" width="18" height="26" fill="#fff" stroke="#333" stroke-width="1.5" />,
    <path d="M11 9h10M11 13h10M11 17h10M11 21h7" stroke="#3a4bd0" stroke-width="1.5" />,
  ]);

export const HandheldIcon = ({size = 32, class: c}: P) =>
  svg(size, c, [
    <rect x="9" y="2" width="14" height="24" rx="2" fill="#3a3a48" />,
    <rect x="11" y="4.5" width="10" height="11" fill="#b8c8a8" />,
    <circle cx="16" cy="21" r="2" fill="#777" />,
    <rect x="5" y="25" width="22" height="5" rx="1.5" fill="#888" />,
    <path d="M25 6a6 6 0 010 8M27.5 3.5a10 10 0 010 13" stroke="#5a5adc" stroke-width="1.6" fill="none" />,
  ]);

export const NewItemIcon = ({size = 28, class: c}: P) =>
  svg(size, c, [
    <path d="M7 3h13l5 5v19H7z" fill="#fff" stroke="#333" stroke-width="1.5" />,
    <circle cx="23" cy="24" r="6" fill="#2b8a3e" />,
    <path d="M23 20.5v7M19.5 24h7" stroke="#fff" stroke-width="2" />,
  ]);

export const TrashIcon = ({size = 28, class: c}: P) =>
  svg(size, c, [
    <path d="M8 9h16l-1.5 19h-13z" fill="#ddd" stroke="#333" stroke-width="1.5" />,
    <path d="M6 7h20M13 5h6M13 12v13M19 12v13M16 12v13" stroke="#333" stroke-width="1.5" />,
  ]);

export const CloudUpIcon = ({size = 28, class: c}: P) =>
  svg(size, c, [
    <path d="M9 24a6 6 0 01-.5-12 8 8 0 0115.5 2 5 5 0 01-1 10z" fill="#eaf1ff" stroke="#2b5bb8" stroke-width="1.5" />,
    <path d="M16 23v-8M12.5 18.5L16 15l3.5 3.5" stroke="#2b5bb8" stroke-width="2" fill="none" />,
  ]);

export const FolderIcon = ({size = 16, class: c, color = '#8aa0d8'}: P & {color?: string}) =>
  svg(size, c, [<path d="M2 8h11l2 3h15v16H2z" fill={color} stroke="#334" stroke-width="1.5" />]);

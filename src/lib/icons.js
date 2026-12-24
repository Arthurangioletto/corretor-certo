// Corretor Certo — ícones (lucide). Importa só o que usa: o Vite elimina o resto.
// Uso: `${icon('phone')}` ou `${icon('calendar', { size: 16, cls: 'muted' })}`
import {
  House, Sun, Moon, Kanban, Calendar, CalendarCheck, CalendarPlus, Users, User, UserPlus,
  Building2, RefreshCw, RotateCw, MessageCircle, Send, Phone, Search, Plus, Check, CircleCheck,
  X, ChevronRight, ChevronLeft, ChevronDown, ArrowLeft, Clock, MapPin, Bot, Hand, Pause, Play,
  Funnel, SlidersHorizontal, Upload, Download, Trash2, Settings, LogOut, Bell, Sparkles, Star,
  TriangleAlert, Info, ShieldCheck, Link, ExternalLink, Copy, FileText, SquarePen, Ellipsis,
  Flame, Snowflake, Handshake, Ban, Trophy, Target, ChartColumn, Wallet, FileCheck,
} from 'lucide';

const ICONS = {
  home: House, house: House, hoje: Sun, sun: Sun, moon: Moon,
  kanban: Kanban, funil: Kanban,
  calendar: Calendar, agenda: Calendar, 'calendar-check': CalendarCheck, 'calendar-plus': CalendarPlus,
  users: Users, clientes: Users, user: User, 'user-plus': UserPlus,
  building: Building2, lancamentos: Building2,
  refresh: RefreshCw, rotate: RotateCw, reativacao: RotateCw,
  'message-circle': MessageCircle, whatsapp: MessageCircle, send: Send,
  phone: Phone, search: Search, plus: Plus, check: Check, 'check-circle': CircleCheck,
  x: X, close: X, 'chevron-right': ChevronRight, 'chevron-left': ChevronLeft, 'chevron-down': ChevronDown,
  'arrow-left': ArrowLeft, back: ArrowLeft,
  clock: Clock, 'map-pin': MapPin, bot: Bot, robo: Bot, hand: Hand, assumir: Hand,
  pause: Pause, play: Play, filter: Funnel, sliders: SlidersHorizontal,
  upload: Upload, download: Download, trash: Trash2, settings: Settings, conta: Settings, 'log-out': LogOut,
  bell: Bell, sparkles: Sparkles, star: Star,
  'alert-triangle': TriangleAlert, alerta: TriangleAlert, info: Info, 'shield-check': ShieldCheck,
  link: Link, 'external-link': ExternalLink, copy: Copy, 'file-text': FileText,
  edit: SquarePen, more: Ellipsis,
  chart: ChartColumn, wallet: Wallet, 'file-check': FileCheck, flame: Flame, snowflake: Snowflake, handshake: Handshake, ban: Ban, trophy: Trophy, target: Target,
};

const attrs = (o) => Object.entries(o).map(([k, v]) => `${k}="${v}"`).join(' ');
const cache = new Map();

/** Devolve o SVG como string. `nome` desconhecido gera aviso e string vazia. */
export function icon(nome, { size = 20, cls = '', label = '' } = {}) {
  const key = `${nome}|${size}|${cls}|${label}`;
  if (cache.has(key)) return cache.get(key);
  const node = ICONS[nome];
  if (!node) { console.warn(`[icons] ícone desconhecido: ${nome}`); return ''; }
  const inner = node.map(([tag, a]) => `<${tag} ${attrs(a)}/>`).join('');
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true" focusable="false"';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon${cls ? ' ' + cls : ''}" ${a11y}>${inner}</svg>`;
  cache.set(key, svg);
  return svg;
}

/** Marca do app (casa + check). `size` em px. */
export function marca(size = 32) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect width="64" height="64" rx="16" fill="#0F5F6E"/><path d="M16 31 32 18l16 13" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 30v14a3 3 0 0 0 3 3h18a3 3 0 0 0 3-3V30" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="m25.5 36 5 5 9-9" fill="none" stroke="#F08A57" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

export const ICON_NAMES = Object.keys(ICONS);

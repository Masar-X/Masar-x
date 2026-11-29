import {
  BookOpen,
  Brain,
  CalendarDays,
  Download,
  FolderOpen,
  Globe,
  GraduationCap,
  Home,
  Newspaper,
  type LucideIcon,
} from "lucide-react";

import { ZaneBotIcon } from "@/components/ai/ZaneBotIcon";

/**
 * Icon per nav item key — shared by the desktop rail (SideNav) and the
 * mobile drawer (MobileNav), so both surfaces always stay in sync.
 */
export const NAV_ICONS: Record<string, LucideIcon> = {
  home: Home,
  news: Newspaper,
  subjects: BookOpen,
  materials: FolderOpen,
  schedules: CalendarDays,
  courses: GraduationCap,
  quizzes: Brain,
  // ZANE identity mark — master asset: apps/web/public/zane/zane-bot.svg.
  assistant: ZaneBotIcon,
  downloads: Download,
  "non-academic": Globe,
};

import { AlarmClockCheck, BookOpen, CalendarCheck, CalendarDays, ClipboardList, ClockAlert, GitPullRequest, Video } from "lucide-react";
import type { JSX } from "react";

export const BRAND = "#3a7d4e";
export const BRAND_DARK = "#0d1a10";

export const icon = (path: JSX.Element) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-[18px] h-[18px]"
  >
    {path}
  </svg>
);

export type NavItem = { path: string; label: string; icon: JSX.Element };
export const mainNav: NavItem[] = [
  {
    path: "/",
    label: "Overview",
    icon: icon(
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>,
    ),
  },
];

export const managementNav: NavItem[] = [
  {
    path: "/announcements",
    label: "Announcements",
    icon: icon(
      <path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />,
    ),
  },
  {
    path: "/audit",
    label: "Audit Logs",
    icon: icon(
      <path d="M9 12h6M9 16h6M9 8h6M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z" />,
    ),
  },
  {
    path: "/curriculum",
    label: "Curriculum",
    icon: icon(
      <>
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </>,
    ),
  },
  {
    path: "/professor-allocation",
    label: "Professor Subject Allocation",
    icon: icon(
      <>
        <path d="M12 14l9-5-9-5-9 5 9 5z" />
        <path d="M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" />
        <path d="M21 9v6" />
      </>,
    ),
  },
  {
    path: "/academic-terms",
    label: "Semester Dates",
    icon: icon(
      <>
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </>,
    ),
  },
  {
    path: "/professors",
    label: "Professors",
    icon: icon(
      <>
        <path d="M12 14l9-5-9-5-9 5 9 5z" />
        <path d="M12 14l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14z" />
      </>,
    ),
  },
  {
    path: "/payroll",
    label: "Payroll",
    icon: icon(
      <>
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <path d="M2 10h20M6 15h2M10 15h4" />
      </>,
    ),
  },
  {
    path: "/payroll/settings",
    label: "Payroll Rates",
    icon: icon(
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z" />
      </>,
    ),
  },
  {
    path: "/staff",
    label: "Staff",
    icon: icon(
      <path d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />,
    ),
  },
  {
    path: "/roles",
    label: "Staff roles",
    icon: icon(<path d="M4 5h16v14H4z M8 10h8 M8 14h5" />),
  },
  {
    path: "/approvals/workflow",
    label: "Approval Flow",
    icon: icon(
      <>
        <circle cx="6" cy="6" r="3" />
        <circle cx="18" cy="18" r="3" />
        <path d="M6 9v9a2 2 0 002 2h7" />
        <path d="M15 6h1a2 2 0 012 2v7" />
      </>,
    ),
  },
  {
    path: "/documents",
    label: "AR & DTR Documents",
    icon: icon(
      <>
        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
        <path d="M14 2v6h6" />
        <path d="M9 13h6M9 17h4" />
      </>,
    ),
  },
];

export const analyticsReports = [
  ["submission-timeliness", "Submission Timeliness", "First filings, official deadlines, and outstanding documents by cutoff."],
  ["cutoff-completion", "Cutoff Completion", "AR and DTR submissions for faculty on the roster through the selected cutoff."],
  ["teaching-coverage", "AR Teaching Coverage", "Classes, topics, and hours documented in the latest AR from each faculty member for this cutoff."],
  ["attendance-exceptions", "Attendance Exceptions", "Missing or overlapping times in DTR entries and linked biometric punch days."],
  ["meeting-coverage", "Meeting Coverage", "Recorded meetings by course, including session status and duration."],
  ["approval-turnaround", "Approval Turnaround", "Review times and pending submissions, ordered by days waiting. Stage and review times appear when recorded."],
  ["meeting-actions", "Meeting Action Items", "Follow-up tasks recorded in meetings during this cutoff."],
  ["faculty-timeline", "Faculty Daily Timeline", "Dated AR entries, DTR times, and meetings for the selected cutoff."],
] as const;

export const analyticsIcons = {
  "submission-timeliness": AlarmClockCheck,
  "cutoff-completion": CalendarCheck,
  "teaching-coverage": BookOpen,
  "attendance-exceptions": ClockAlert,
  "meeting-coverage": Video,
  "approval-turnaround": GitPullRequest,
  "meeting-actions": ClipboardList,
  "faculty-timeline": CalendarDays,
};

export const analyticsNav: NavItem[] = analyticsReports.map(([slug, label]) => {
  const Icon = analyticsIcons[slug];
  return { path: `/analytics/${slug}`, label, icon: <Icon size={18} strokeWidth={1.6} /> };
});

export const hardwareNav: NavItem[] = [
  {
    path: "/enroll",
    label: "Enroll",
    icon: icon(
      <>
        <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
        <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
        <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
        <path d="M2 12a10 10 0 0 1 18-6" />
        <path d="M2 16h.01" />
        <path d="M21.8 16c.2-2 .131-5.354 0-6" />
        <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
        <path d="M8.65 22c.21-.66.45-1.32.57-2" />
        <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
      </>,
    ),
  },
  {
    path: "/authenticator",
    label: "Authenticator",
    icon: icon(
      <>
        <path d="M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" />
        <path d="M17.657 6.343A8 8 0 1 1 6.343 17.657 8 8 0 0 1 17.657 6.343" />
        <path d="M12 2v2M12 20v2M2 12h2M20 12h2" />
      </>,
    ),
  },
  {
    path: "/devices",
    label: "Assign Biometrics",
    icon: icon(
      <>
        <path d="M9 17H7A5 5 0 0 1 7 7h2" />
        <path d="M15 7h2a5 5 0 1 1 0 10h-2" />
        <path d="M8 12h8" />
      </>,
    ),
  },
  {
    path: "/ota",
    label: "OTA",
    icon: icon(
      <>
        <path d="M12 16V4" />
        <path d="M7 9l5-5 5 5" />
        <path d="M4 20h16" />
      </>,
    ),
  },
];

export const supportNav: NavItem[] = [
  {
    path: "/tickets",
    label: "Tickets",
    icon: icon(
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3" />
        <path d="M12 17h.01" />
      </>,
    ),
  },
  {
    path: "/support/messages",
    label: "Messaging",
    icon: icon(
      <>
        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
      </>,
    ),
  },
];

export const settingsNav: NavItem[] = [
  {
    path: "/aiml",
    label: "AI / ML",
    icon: icon(
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 2v3M12 19v3M4.22 4.22l2.12 2.12M17.66 17.66l2.12 2.12M2 12h3M19 12h3M4.22 19.78l2.12-2.12M17.66 6.34l2.12-2.12" />
      </>,
    ),
  },
  {
    path: "/database",
    label: "Database",
    icon: icon(
      <>
        <ellipse cx="12" cy="5" rx="9" ry="3" />
        <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
        <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
      </>,
    ),
  },
  {
    path: "/database/egress",
    label: "Database Egress",
    icon: icon(
      <>
        <path d="M3 3v18h18" />
        <path d="M18 17V9M13 17V5M8 17v-3" />
      </>,
    ),
  },
  {
    path: "/hardware-monitoring",
    label: "Hardware Monitoring",
    icon: icon(<path d="M4 17l6-6-6-6M12 19h8" />),
  },
  {
    path: "/software-monitoring",
    label: "Software Monitoring",
    icon: icon(<path d="M22 12h-4l-3 9L9 3l-3 9H2" />),
  },
  {
    path: "/system-logs",
    label: "System Logs",
    icon: icon(
      <>
        <path d="M4 17l6-6-6-6M12 19h8" />
      </>,
    ),
  },
  {
    path: "/settings/user",
    label: "User Settings",
    icon: icon(
      <>
        <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </>,
    ),
  },
];

export const allNav = [
  ...mainNav,
  ...managementNav,
  ...analyticsNav,
  ...hardwareNav,
  ...supportNav,
  ...settingsNav,
];

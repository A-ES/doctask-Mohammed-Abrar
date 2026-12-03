import { ChartConfig } from "@/components/ui/chart";

export const app1User = {
  name: "Alex Morgan",
  initials: "AM",
  email: "alex.morgan@anchora.ai",
  avatar:
    "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80",
};

export const app1ChartConfig = {
  opened: {
    label: "Opened",
    color: "#6366f1",
  },
  completed: {
    label: "Completed",
    color: "#10b981",
  },
} satisfies ChartConfig;

export const app1Chart = [
  { week: "W1", opened: 32, completed: 28 },
  { week: "W2", opened: 45, completed: 39 },
  { week: "W3", opened: 28, completed: 34 },
  { week: "W4", opened: 52, completed: 48 },
  { week: "W5", opened: 41, completed: 50 },
  { week: "W6", opened: 60, completed: 58 },
  { week: "W7", opened: 48, completed: 62 },
  { week: "W8", opened: 38, completed: 54 },
];

export interface App1Project {
  id: string;
  name: string;
  status: "In progress" | "In review" | "Planning";
  description: string;
  progress: number;
  dueDate: string;
  team: {
    name: string;
    initials: string;
    avatar: string;
  }[];
}

export const app1Projects: App1Project[] = [
  {
    id: "proj-1",
    name: "Microfinance Corpus Review",
    status: "In progress",
    description: "Regulatory compliance analysis on rural lending portfolio",
    progress: 74,
    dueDate: "Nov 30, 2026",
    team: [
      {
        name: "Alex Morgan",
        initials: "AM",
        avatar:
          "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80",
      },
      {
        name: "Sarah Chen",
        initials: "SC",
        avatar:
          "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80",
      },
      {
        name: "Marcus Bell",
        initials: "MB",
        avatar:
          "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80",
      },
    ],
  },
  {
    id: "proj-2",
    name: "Satin Creditcare Audit",
    status: "In review",
    description: "Verification of APR disclosure and interest rate caps against RBI limits",
    progress: 92,
    dueDate: "Dec 05, 2026",
    team: [
      {
        name: "Sarah Chen",
        initials: "SC",
        avatar:
          "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80",
      },
      {
        name: "David Kim",
        initials: "DK",
        avatar:
          "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80",
      },
    ],
  },
  {
    id: "proj-3",
    name: "Equitas SFB Loan Portfolio",
    status: "Planning",
    description: "Extraction and citation provenance mapping for small business credit",
    progress: 35,
    dueDate: "Dec 18, 2026",
    team: [
      {
        name: "Alex Morgan",
        initials: "AM",
        avatar:
          "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80",
      },
      {
        name: "Marcus Bell",
        initials: "MB",
        avatar:
          "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80",
      },
    ],
  },
];

export interface App1Activity {
  id: string;
  person: {
    name: string;
    initials: string;
    avatar: string;
  };
  action: string;
  time: string;
}

export const app1Activity: App1Activity[] = [
  {
    id: "act-1",
    person: {
      name: "Sarah Chen",
      initials: "SC",
      avatar:
        "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80",
    },
    action: "approved 14 compliance findings in Equitas Portfolio",
    time: "10m ago",
  },
  {
    id: "act-2",
    person: {
      name: "Marcus Bell",
      initials: "MB",
      avatar:
        "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80",
    },
    action: "flagged rate cap breach in Satin agreement section 4.2",
    time: "42m ago",
  },
  {
    id: "act-3",
    person: {
      name: "David Kim",
      initials: "DK",
      avatar:
        "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80",
    },
    action: "uploaded 8 PDF loan schedules to Microfinance Corpus",
    time: "2h ago",
  },
  {
    id: "act-4",
    person: {
      name: "Alex Morgan",
      initials: "AM",
      avatar:
        "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80",
    },
    action: "exported full compliance audit report for Q4",
    time: "4h ago",
  },
];


"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { 
  CheckSquare, 
  Repeat, 
  Layers, 
  BookOpen, 
  Compass,
  FileText, 
  Settings,
  GitPullRequest
} from "lucide-react";

interface ProjectNavProps {
  projectId: string;
  isViewer: boolean;
}

export default function ProjectNav({ projectId, isViewer }: ProjectNavProps) {
  const pathname = usePathname();

  const navItems = [
    { label: "Issues", href: `/projects/${projectId}/issues`, icon: CheckSquare },
    { label: "Cycles", href: `/projects/${projectId}/cycles`, icon: Repeat },
    { label: "Modules", href: `/projects/${projectId}/modules`, icon: Layers },
    { label: "ADRs", href: `/projects/${projectId}/adrs`, icon: BookOpen },
    { label: "RFCs", href: `/projects/${projectId}/rfcs`, icon: FileText },
  ];

  if (!isViewer) {
    navItems.push({ label: "Onboarding", href: `/projects/${projectId}/onboarding`, icon: Compass });
    navItems.push({ label: "Settings", href: `/projects/${projectId}/settings`, icon: Settings });
  }

  return (
    <nav className="flex items-center space-x-1 overflow-x-auto no-scrollbar py-1">
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive = pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              isActive
                ? "bg-primary/10 border border-primary/25 text-primary font-semibold shadow-2xs"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/60 border border-transparent"
            }`}
          >
            <Icon className={`w-3.5 h-3.5 ${isActive ? "text-primary" : "text-muted-foreground"}`} />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}


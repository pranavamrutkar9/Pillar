import type { Metadata } from "next";
import { ReactNode } from "react";
import Link from "next/link";
import { getProjectByIdAction } from "../../../../actions/projectActions";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../../../lib/auth";
import PillarLogo from "../../../../components/PillarLogo";
import NotificationCenter from "../../../../components/NotificationCenter";
import GlobalSearch from "../../../../components/Search/GlobalSearch";
import ProjectNav from "../../../../components/ProjectNav";
import { ThemeToggle } from "../../../../components/ThemeToggle";
import { UserMenu } from "../../../../components/UserMenu";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function ProjectLayout(props: { params: Promise<{ projectId: string }>, children: ReactNode }) {
  const { projectId } = await props.params;
  const session = await getServerSession(authOptions);
  
  const project = await getProjectByIdAction(projectId);
  if (!project) notFound();

  const cookieStore = await cookies();
  const sessionToken = 
    cookieStore.get("next-auth.session-token")?.value || 
    cookieStore.get("__Secure-next-auth.session-token")?.value;

  const isViewer = !session?.user;

  return (
    <div className="h-screen bg-background text-foreground font-sans flex flex-col transition-colors overflow-hidden">
      
      {/* Sticky Glass Header matching Workspace Header */}
      <header className="shrink-0 border-b border-border bg-card/80 backdrop-blur-md sticky top-0 z-30 transition-colors">
        <div className="max-w-7xl 2xl:max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8">
          
          {/* Top Row: Breadcrumbs & Utilities */}
          <div className="flex justify-between items-center h-14 border-b border-border/60">
            <div className="flex items-center gap-3 text-xs">
              <PillarLogo
                href="/workspaces"
                size={22}
                textClassName="text-base font-bold tracking-tight text-foreground"
              />
              <span className="text-border select-none">/</span>
              <Link 
                href={`/workspaces/${project.workspaceId}`} 
                className="text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1 font-medium"
              >
                <span>Workspace</span>
              </Link>
              <span className="text-border select-none">/</span>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-foreground text-sm tracking-tight">{project.name}</span>
                <span className="text-[11px] font-mono text-muted-foreground px-1.5 py-0.5 rounded bg-muted border border-border">
                  {project.slug}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <GlobalSearch workspaceId={project.workspaceId} sessionToken={sessionToken} />
              <ThemeToggle />
              <NotificationCenter sessionToken={sessionToken} />
              {session?.user && <UserMenu user={session.user} />}
            </div>
          </div>
          
          {/* Bottom Row: Tab Navigation */}
          <div className="py-1.5">
            <ProjectNav projectId={projectId} isViewer={isViewer} />
          </div>

        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-7xl 2xl:max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col min-h-0 overflow-y-auto custom-scrollbar">
        {props.children}
      </main>
    </div>
  );
}

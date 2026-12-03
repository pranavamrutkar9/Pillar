"use client";

import React from 'react';
import { useProjectStore } from './ProjectStore';
import { 
  DndContext, 
  closestCenter, 
  KeyboardSensor, 
  PointerSensor, 
  useSensor, 
  useSensors, 
  DragEndEvent, 
  DragOverlay, 
  defaultDropAnimationSideEffects 
} from '@dnd-kit/core';
import { 
  SortableContext, 
  verticalListSortingStrategy, 
  useSortable 
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useDroppable } from '@dnd-kit/core';
import Link from 'next/link';
import { CheckCircle2, Box, MoreHorizontal } from 'lucide-react';

export function getStatusDotColor(statusName: string, customColor?: string) {
  if (customColor) return customColor;
  const name = (statusName || '').toLowerCase();
  if (name.includes('done') || name.includes('complete') || name.includes('shipped')) return '#10b981'; // emerald
  if (name.includes('progress') || name.includes('doing') || name.includes('active')) return '#3b82f6'; // blue
  if (name.includes('review') || name.includes('testing')) return '#a855f7'; // purple
  if (name.includes('todo') || name.includes('ready') || name.includes('backlog') || name.includes('unstarted')) return '#a1a1aa'; // neutral zinc-400
  return '#71717a';
}

export function PriorityIndicator({ priority }: { priority?: string }) {
  const p = (priority || '').toUpperCase();
  if (p === 'URGENT') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-rose-600 dark:text-rose-400 bg-rose-500/10 px-1.5 py-0.5 rounded border border-rose-500/25 shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
        Urgent
      </span>
    );
  }
  if (p === 'HIGH') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-600 dark:text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/25 shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
        High
      </span>
    );
  }
  if (p === 'MEDIUM' || p === 'MED') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-600 dark:text-amber-300 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20 shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
        Med
      </span>
    );
  }
  if (p === 'LOW') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-sky-600 dark:text-sky-400 bg-sky-500/10 px-1.5 py-0.5 rounded border border-sky-500/25 shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
        Low
      </span>
    );
  }
  return null;
}

function SortableIssueCard({ issue, projectSlug, projectId, isDone, compact = false, minimalCard = false }: { issue: any, projectSlug: string, projectId: string, isDone: boolean, compact?: boolean, minimalCard?: boolean }) {
  const { isViewer } = useProjectStore();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ 
    id: issue.id,
    data: { type: 'Issue', issue },
    disabled: isViewer
  });
  
  const style = { 
    transform: CSS.Transform.toString(transform), 
    transition,
    opacity: isDragging ? 0.35 : 1
  };

  return (
    <div 
      ref={setNodeRef} 
      style={style} 
      {...attributes} 
      {...listeners} 
      className={`${compact ? 'p-2.5' : 'p-3.5'} bg-card rounded-xl shadow-2xs border border-border hover:border-primary/40 transition-all select-none group ${isViewer ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'}`}
    >
      {/* Top Row: Issue Key & Priority */}
      <div className="flex justify-between items-center mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {isDone && (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          )}
          <Link 
            href={`/projects/${projectId}/issues/${issue.sequenceId}`} 
            className="text-xs font-mono font-medium text-muted-foreground hover:text-foreground transition-colors truncate"
            onClick={(e) => isDragging && e.preventDefault()}
          >
            {projectSlug}-{issue.sequenceId}
          </Link>
        </div>
        <PriorityIndicator priority={issue.priority} />
      </div>

      {/* Title */}
      <Link 
        href={`/projects/${projectId}/issues/${issue.sequenceId}`}
        className="text-xs font-medium text-foreground leading-snug hover:text-primary transition-colors block my-2 line-clamp-2"
        onClick={(e) => isDragging && e.preventDefault()}
      >
        {issue.title}
      </Link>

      {/* Bottom Row: Module & Estimate */}
      {(!minimalCard || (issue.estimate !== null && issue.estimate !== undefined)) && (
        <div className="flex items-center justify-between pt-1 text-[11px] text-muted-foreground">
          {!minimalCard ? (
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              {issue.module && (
                <span className="text-[10px] text-foreground/80 bg-muted/70 border border-border px-1.5 py-0.5 rounded flex items-center gap-1 truncate max-w-[150px]" title={issue.module.name}>
                  <Box className="w-3 h-3 text-muted-foreground shrink-0" />
                  <span className="truncate">{issue.module.name}</span>
                </span>
              )}
              {issue.cycle && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted/50 text-muted-foreground border border-border/80 truncate max-w-[110px]" title={issue.cycle.name}>
                  {issue.cycle.name}
                </span>
              )}
            </div>
          ) : (
            <span />
          )}

          {issue.estimate !== null && issue.estimate !== undefined && (
            <span className="text-[10px] font-mono font-medium text-muted-foreground bg-muted/70 border border-border px-1.5 py-0.5 rounded shrink-0 ml-1">
              {issue.estimate}p
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function StatusColumn({ status, issues, projectSlug, projectId, compact = false, minimalCard = false }: { status: any, issues: any[], projectSlug: string, projectId: string, compact?: boolean, minimalCard?: boolean }) {
  const { setNodeRef } = useDroppable({
    id: status.id,
    data: { type: 'Column', status }
  });

  const dotColor = getStatusDotColor(status.name, status.color);
  const isDone = !!(status.isDone || (status.name && /done|complete|shipped/i.test(status.name)));

  return (
    <div className={`flex-1 ${compact ? 'min-w-[215px] p-2.5' : 'min-w-[280px] p-3'} bg-muted/25 border border-border rounded-xl flex flex-col h-full min-h-0 shadow-2xs`}>
      {/* Column Header */}
      <div className="flex items-center justify-between mb-2.5 px-1 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: dotColor }} />
          <h3 className="font-medium text-xs text-foreground truncate">
            {status.name}
          </h3>
          <span className="text-[11px] font-mono text-muted-foreground bg-card px-1.5 py-0.2 rounded border border-border ml-0.5 shrink-0">
            {issues.length}
          </span>
        </div>
        <button 
          type="button" 
          aria-label="Column actions"
          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shrink-0"
        >
          <MoreHorizontal className="w-3.5 h-3.5" />
        </button>
      </div>
      
      {/* Cards List / Droppable */}
      <div 
        ref={setNodeRef} 
        className="flex-1 min-h-0 overflow-y-auto p-1 custom-scrollbar space-y-2.5"
      >
        <SortableContext id={status.id} items={issues.map(i => i.id)} strategy={verticalListSortingStrategy}>
          {issues.length === 0 ? (
            <div className="h-28 flex items-center justify-center border border-dashed border-border rounded-lg text-muted-foreground text-[11px]">
              No issues
            </div>
          ) : (
            issues.map(issue => (
              <SortableIssueCard 
                key={issue.id} 
                issue={issue} 
                projectSlug={projectSlug} 
                projectId={projectId} 
                isDone={isDone}
                compact={compact}
                minimalCard={minimalCard}
              />
            ))
          )}
        </SortableContext>
      </div>
    </div>
  );
}

export default function BoardView({ issues, compact = false, minimalCard = false }: { issues: any[], compact?: boolean, minimalCard?: boolean }) {
  const { project, updateIssueStatusAndPosition } = useProjectStore();
  const statuses = project.issueStatuses || [];
  const [activeIssue, setActiveIssue] = React.useState<any | null>(null);
  const [isMounted, setIsMounted] = React.useState(false);

  React.useEffect(() => {
    setIsMounted(true);
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor)
  );

  const handleDragStart = (event: any) => {
    const { active } = event;
    if (active.data.current?.type === 'Issue') {
      setActiveIssue(active.data.current.issue);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveIssue(null);
    const { active, over } = event;
    if (!over) return;

    const issueId = active.id as string;
    const overId = over.id as string;
    const draggedIssue = issues.find(i => i.id === issueId);
    if (!draggedIssue) return;

    let newStatusId = statuses.find((s:any) => s.id === overId)?.id;
    let overIssue = issues.find(i => i.id === overId);

    if (!newStatusId && overIssue) {
      newStatusId = overIssue.statusId;
    }

    if (!newStatusId) return;

    let columnIssues = issues.filter(i => i.statusId === newStatusId).sort((a,b) => (a.position||0) - (b.position||0));
    
    if (draggedIssue.statusId === newStatusId) {
      columnIssues = columnIssues.filter(i => i.id !== issueId);
    }

    let newPosition = 0;

    if (newStatusId === overId) {
      newPosition = columnIssues.length > 0 ? (columnIssues[columnIssues.length - 1].position || 0) + 65536 : 65536;
    } else if (overIssue) {
      const isBelow = active.rect.current.translated && active.rect.current.translated.top > over.rect.top + over.rect.height / 2;
      
      const overIndex = columnIssues.findIndex(i => i.id === overId);
      const insertIndex = isBelow ? overIndex + 1 : overIndex;

      const prevIssue = columnIssues[insertIndex - 1];
      const nextIssue = columnIssues[insertIndex];

      if (prevIssue && nextIssue) {
        newPosition = (prevIssue.position + nextIssue.position) / 2;
      } else if (prevIssue) {
        newPosition = prevIssue.position + 65536;
      } else if (nextIssue) {
        newPosition = nextIssue.position / 2;
      } else {
        newPosition = 65536;
      }
    }

    if (draggedIssue.statusId !== newStatusId || draggedIssue.position !== newPosition) {
      updateIssueStatusAndPosition(issueId, newStatusId, newPosition);
    }
  };

  if (!isMounted) {
    return (
      <div className="flex-1 min-h-0 w-full flex gap-3.5 items-stretch overflow-x-auto custom-scrollbar">
        {statuses.map((status: any) => (
          <div key={status.id} className={`flex-1 ${compact ? 'min-w-[215px] p-2.5' : 'min-w-[280px] p-3'} bg-muted/25 border border-border rounded-xl flex flex-col h-full min-h-0`}>
            <div className="flex items-center gap-2 mb-3 px-1 shrink-0">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: getStatusDotColor(status.name, status.color) }} />
              <h3 className="font-medium text-xs text-foreground">
                {status.name}
              </h3>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <DndContext 
      sensors={sensors} 
      collisionDetection={closestCenter} 
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="flex-1 min-h-0 w-full flex gap-3.5 items-stretch overflow-x-auto custom-scrollbar">
        {statuses.map((status: any) => (
          <StatusColumn 
            key={status.id} 
            status={status} 
            issues={issues.filter(i => i.statusId === status.id)} 
            projectSlug={project.slug} 
            projectId={project.id}
            compact={compact}
            minimalCard={minimalCard}
          />
        ))}
      </div>
      
      <DragOverlay dropAnimation={{ sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: '0.4' } } }) }}>
        {activeIssue ? (
          <div className="p-3.5 bg-card rounded-xl shadow-xl border border-primary/40 opacity-95 w-72">
            <span className="text-xs font-mono font-medium text-muted-foreground">{project.slug}-{activeIssue.sequenceId}</span>
            <h4 className="text-xs font-medium text-foreground mt-1">{activeIssue.title}</h4>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

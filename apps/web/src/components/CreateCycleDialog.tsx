"use client";

import React, { useState, useMemo } from 'react';
import { Calendar, X, Search, Box, Loader2 } from 'lucide-react';
import { PriorityIndicator } from './BoardView';
import { createCycleAction } from '../actions/cycleActions';
import { useRouter } from 'next/navigation';

interface CreateCycleDialogProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  projectSlug: string;
  availableIssues: any[];
  onCycleCreated: (newCycle: any) => void;
}

export default function CreateCycleDialog({
  isOpen,
  onClose,
  projectId,
  projectSlug,
  availableIssues = [],
  onCycleCreated,
}: CreateCycleDialogProps) {
  const router = useRouter();

  // Default dates: today and 13 days later (14-day cycle)
  const defaultStartDate = useMemo(() => {
    const d = new Date();
    return d.toISOString().split('T')[0];
  }, []);

  const defaultEndDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 13);
    return d.toISOString().split('T')[0];
  }, []);

  const [name, setName] = useState('');
  const [startsAt, setStartsAt] = useState(defaultStartDate);
  const [endsAt, setEndsAt] = useState(defaultEndDate);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIssueIds, setSelectedIssueIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Calculate duration in days
  const durationDays = useMemo(() => {
    if (!startsAt || !endsAt) return 0;
    const start = new Date(startsAt);
    const end = new Date(endsAt);
    const diffTime = end.getTime() - start.getTime();
    const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1;
    return diffDays > 0 ? diffDays : 0;
  }, [startsAt, endsAt]);

  // Filter issues based on search
  const filteredIssues = useMemo(() => {
    if (!searchQuery.trim()) return availableIssues;
    const q = searchQuery.toLowerCase().trim();
    return availableIssues.filter((issue) => {
      const key = `${projectSlug}-${issue.sequenceId}`.toLowerCase();
      const title = (issue.title || '').toLowerCase();
      const moduleName = (issue.module?.name || '').toLowerCase();
      return key.includes(q) || title.includes(q) || moduleName.includes(q);
    });
  }, [availableIssues, searchQuery, projectSlug]);

  // Checkbox select all for filtered list
  const allFilteredSelected = useMemo(() => {
    return filteredIssues.length > 0 && filteredIssues.every((i) => selectedIssueIds.has(i.id));
  }, [filteredIssues, selectedIssueIds]);

  const toggleSelectAllFiltered = () => {
    const newSet = new Set(selectedIssueIds);
    if (allFilteredSelected) {
      filteredIssues.forEach((i) => newSet.delete(i.id));
    } else {
      filteredIssues.forEach((i) => newSet.add(i.id));
    }
    setSelectedIssueIds(newSet);
  };

  const toggleSelectIssue = (issueId: string) => {
    const newSet = new Set(selectedIssueIds);
    if (newSet.has(issueId)) {
      newSet.delete(issueId);
    } else {
      newSet.add(issueId);
    }
    setSelectedIssueIds(newSet);
  };

  // Story points sum of selected issues
  const totalSelectedPoints = useMemo(() => {
    return availableIssues
      .filter((i) => selectedIssueIds.has(i.id))
      .reduce((acc, i) => acc + (typeof i.estimate === 'number' ? i.estimate : 0), 0);
  }, [availableIssues, selectedIssueIds]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Please provide a cycle name.');
      return;
    }

    if (!startsAt || !endsAt) {
      setError('Please select start and end dates.');
      return;
    }

    const start = new Date(startsAt);
    const end = new Date(endsAt);
    if (start >= end) {
      setError('End date must be after start date.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        name: name.trim(),
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        issueIds: Array.from(selectedIssueIds),
      };

      const newCycle = await createCycleAction(projectId, payload);
      onCycleCreated(newCycle);
      setName('');
      setSelectedIssueIds(new Set());
      setSearchQuery('');
      onClose();
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Failed to create cycle.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div 
        className="w-full max-w-2xl max-h-[92vh] flex flex-col bg-card text-card-foreground border border-border rounded-2xl shadow-2xl overflow-hidden"
        role="dialog"
        aria-modal="true"
      >
        {/* Dialog Header */}
        <div className="flex items-start justify-between p-5 border-b border-border shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/20 text-primary">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-foreground tracking-tight">Create Cycle</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Define the cycle details and add issues to plan the work.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5 custom-scrollbar">
            
            {error && (
              <div className="p-3 text-xs text-destructive bg-destructive/10 border border-destructive/30 rounded-xl">
                {error}
              </div>
            )}

            {/* Section A: Cycle Details */}
            <div className="space-y-3">
              <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Cycle Details
              </div>

              {/* Cycle Name */}
              <div>
                <label className="block text-xs font-medium text-foreground/90 mb-1">
                  Cycle Name <span className="text-destructive">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Cycle 7 — Policy Engine Enhancements"
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors"
                />
              </div>

              {/* Dates & Duration Row */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                {/* Start Date */}
                <div className="sm:col-span-5">
                  <label className="block text-xs font-medium text-foreground/90 mb-1">
                    Start Date <span className="text-destructive">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="date"
                      required
                      value={startsAt}
                      onChange={(e) => setStartsAt(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-input/50 text-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors"
                    />
                  </div>
                </div>

                {/* End Date */}
                <div className="sm:col-span-5">
                  <label className="block text-xs font-medium text-foreground/90 mb-1">
                    End Date <span className="text-destructive">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="date"
                      required
                      value={endsAt}
                      onChange={(e) => setEndsAt(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-input/50 text-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors"
                    />
                  </div>
                </div>

                {/* Calculated Duration Badge */}
                <div className="sm:col-span-2">
                  <div className="h-[34px] px-2.5 rounded-xl border border-primary/25 bg-primary/10 flex items-center justify-center gap-1.5 text-primary text-xs font-medium">
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    <span>{durationDays} days</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Section B: Add Issues to Cycle */}
            <div className="space-y-3 pt-2 border-t border-border">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-foreground">
                    Add Issues to Cycle
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Click issues from the project backlog to include in this cycle.
                  </p>
                </div>
                {filteredIssues.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleSelectAllFiltered}
                    className="text-[11px] font-medium text-muted-foreground hover:text-primary transition-colors cursor-pointer"
                  >
                    {allFilteredSelected ? 'Deselect All' : 'Select All'}
                  </button>
                )}
              </div>

              {/* Issue Search Bar */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search issues by title or identifier..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-border bg-input/50 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors"
                />
              </div>

              {/* Issues Selection Table */}
              <div className="border border-border rounded-xl bg-background/60 overflow-hidden shadow-2xs max-h-56 overflow-y-auto custom-scrollbar">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-muted/95 backdrop-blur-xs text-[11px] font-medium border-b border-border text-muted-foreground z-10">
                    <tr>
                      <th className="px-3 py-2 font-normal w-24">Key</th>
                      <th className="px-3 py-2 font-normal">Title</th>
                      <th className="px-3 py-2 font-normal w-32">Module</th>
                      <th className="px-3 py-2 font-normal w-20">Priority</th>
                      <th className="px-3 py-2 font-normal w-16 text-right">Estimate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 text-foreground">
                    {filteredIssues.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground text-xs">
                          {searchQuery ? 'No issues match your search.' : 'No backlog issues available.'}
                        </td>
                      </tr>
                    ) : (
                      filteredIssues.map((issue) => {
                        const isSelected = selectedIssueIds.has(issue.id);

                        return (
                          <tr
                            key={issue.id}
                            onClick={() => toggleSelectIssue(issue.id)}
                            className={`cursor-pointer transition-colors border-l-2 select-none ${
                              isSelected
                                ? 'bg-primary/15 border-l-primary text-foreground font-medium'
                                : 'border-l-transparent hover:bg-muted/40 text-foreground/90'
                            }`}
                          >
                            <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground font-medium whitespace-nowrap">
                              {projectSlug}-{issue.sequenceId}
                            </td>

                            <td className="px-3 py-2">
                              <span className="font-medium text-xs text-foreground line-clamp-1">
                                {issue.title}
                              </span>
                            </td>

                            <td className="px-3 py-2">
                              {issue.module ? (
                                <span className="text-[10px] text-foreground/80 bg-muted border border-border px-1.5 py-0.5 rounded flex items-center gap-1 truncate max-w-[120px]">
                                  <Box className="w-3 h-3 text-muted-foreground shrink-0" />
                                  <span className="truncate">{issue.module.name}</span>
                                </span>
                              ) : (
                                <span className="text-muted-foreground text-xs">-</span>
                              )}
                            </td>

                            <td className="px-3 py-2">
                              <PriorityIndicator priority={issue.priority} />
                            </td>

                            <td className="px-3 py-2 text-right">
                              {issue.estimate !== null && issue.estimate !== undefined ? (
                                <span className="text-[10px] font-mono font-medium text-muted-foreground bg-muted border border-border px-1.5 py-0.5 rounded">
                                  {issue.estimate}p
                                </span>
                              ) : (
                                <span className="text-muted-foreground text-xs">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

          </div>

          {/* Dialog Footer */}
          <div className="p-4 px-5 border-t border-border bg-card flex items-center justify-between shrink-0">
            <div className="text-xs text-muted-foreground font-medium">
              <span>{selectedIssueIds.size} issues selected</span>
              <span className="mx-2 text-border">·</span>
              <span>{totalSelectedPoints} story points</span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || !name.trim()}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] transition-all shadow-xs disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
              >
                {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Create Cycle</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

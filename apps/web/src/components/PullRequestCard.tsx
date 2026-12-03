import React from 'react';
import { GitPullRequest, CheckCircle2, XCircle, Clock, AlertCircle } from 'lucide-react';

interface PRProps {
  pr: any;
}

export function PullRequestCard({ pr }: PRProps) {
  const getStatusColor = () => {
    switch (pr.state) {
      case 'OPEN': return 'text-emerald-500 bg-emerald-500/10 border-emerald-500/25';
      case 'MERGED': return 'text-primary bg-primary/10 border-primary/25';
      case 'CLOSED': return 'text-destructive bg-destructive/10 border-destructive/25';
      case 'DRAFT': return 'text-muted-foreground bg-muted border-border';
      default: return 'text-muted-foreground bg-muted border-border';
    }
  };

  const getCiIcon = () => {
    switch (pr.ciState) {
      case 'SUCCESS': return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />;
      case 'FAILURE': return <XCircle className="w-3.5 h-3.5 text-destructive" />;
      case 'PENDING': return <Clock className="w-3.5 h-3.5 text-amber-500" />;
      default: return <AlertCircle className="w-3.5 h-3.5 text-muted-foreground" />;
    }
  };

  return (
    <div className="flex flex-col border border-border rounded-xl p-3.5 bg-muted/30 hover:bg-muted/50 transition-colors">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center space-x-2">
          <GitPullRequest className="w-4 h-4 text-primary" />
          <a 
            href={pr.url || '#'} 
            target="_blank" 
            rel="noopener noreferrer" 
            className="text-xs font-semibold text-foreground hover:underline truncate max-w-[220px]"
          >
            {pr.title}
          </a>
          <span className="text-xs font-mono text-muted-foreground">#{pr.number}</span>
        </div>
        <span className={`px-2 py-0.5 text-[10px] font-mono font-medium rounded border ${getStatusColor()}`}>
          {pr.state}
        </span>
      </div>

      <div className="flex items-center space-x-3 text-xs text-muted-foreground mb-3">
        <div className="flex items-center space-x-1.5">
          {pr.authorAvatarUrl ? (
            <img src={pr.authorAvatarUrl} alt={pr.authorGithubLogin} className="w-4 h-4 rounded-full border border-border" />
          ) : (
            <div className="w-4 h-4 rounded-full bg-muted" />
          )}
          <span className="font-mono text-[11px]">{pr.authorGithubLogin || 'Unknown'}</span>
        </div>
        {pr.reviewDecision && (
          <div className="flex items-center">
            <span className={`text-[11px] font-medium ${pr.reviewDecision === 'APPROVED' ? 'text-emerald-500' : 'text-amber-500'}`}>
              {pr.reviewDecision.replace('_', ' ')}
            </span>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between mt-auto pt-2.5 border-t border-border text-[11px] text-muted-foreground">
        <div className="flex items-center space-x-1.5">
          {getCiIcon()}
          <span>
            {pr.ciState ? pr.ciState.charAt(0) + pr.ciState.slice(1).toLowerCase() : 'No Checks'}
          </span>
        </div>
        
        <div className="flex items-center space-x-2 font-mono">
          <span className="text-emerald-500">+{pr.additions}</span>
          <span className="text-destructive">-{pr.deletions}</span>
          <span>{pr.commitCount}c</span>
        </div>
      </div>
    </div>
  );
}

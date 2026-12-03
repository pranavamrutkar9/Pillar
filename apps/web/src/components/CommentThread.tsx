"use client";

import { useState } from "react";
import { createCommentAction } from "../actions/commentActions";
import TiptapEditor from "./TiptapEditor";
import { format } from "date-fns";
import { MessageSquare, CornerDownRight, Send } from "lucide-react";

export default function CommentThread({ issueId, projectId, comments }: { issueId: string, projectId: string, comments: any[] }) {
  const [body, setBody] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [replyTo, setReplyTo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent, parentId: string | null = null) => {
    e.preventDefault();
    if (!body) return;
    setLoading(true);

    try {
      await createCommentAction(projectId, issueId, { body, parentId });
      setBody(null);
      setReplyTo(null);
    } catch (err) {
      console.error(err);
      alert("Failed to post comment");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-card text-card-foreground border border-border rounded-2xl p-6 shadow-xs space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm text-foreground flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-primary" />
          Comments
          <span className="text-xs px-2 py-0.5 rounded-full bg-muted border border-border text-muted-foreground font-mono font-medium">
            {comments.length}
          </span>
        </h3>
      </div>
      
      <div className="space-y-4">
        {comments.map((comment: any) => (
          <div key={comment.id} className="space-y-3">
            <div className="border border-border p-4 rounded-xl bg-muted/25 shadow-2xs transition-all hover:border-primary/30">
              <div className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-full bg-primary/15 border border-primary/25 flex items-center justify-center text-xs font-semibold text-primary shrink-0">
                  {comment.author?.username?.[0]?.toUpperCase() || 'U'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">{comment.author?.username || 'Unknown'}</span>
                    <span className="text-[11px] text-muted-foreground">
                      {format(new Date(comment.createdAt), 'MMM d, h:mm a')}
                    </span>
                  </div>
                  <div className="mt-2 text-sm text-foreground/90">
                    <TiptapEditor value={comment.body} onChange={() => {}} editable={false} />
                  </div>
                  
                  <div className="mt-3 flex justify-end">
                    <button 
                      onClick={() => setReplyTo(replyTo === comment.id ? null : comment.id)} 
                      className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <CornerDownRight className="w-3 h-3" />
                      {replyTo === comment.id ? "Cancel" : "Reply"}
                    </button>
                  </div>

                  {/* Reply Form */}
                  {replyTo === comment.id && (
                    <form onSubmit={(e) => handleSubmit(e, comment.id)} className="mt-3 p-3 border border-border rounded-xl bg-card/80">
                      <TiptapEditor value={body} onChange={setBody} />
                      <div className="mt-3 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setReplyTo(null)}
                          className="px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button 
                          type="submit" 
                          disabled={loading || !body} 
                          className="px-3 py-1.5 bg-primary text-primary-foreground hover:opacity-90 rounded-lg text-xs font-semibold disabled:opacity-50 transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          {loading ? "Posting..." : "Reply"}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            </div>

            {/* Replies (1 level deep) */}
            {comment.replies && comment.replies.length > 0 && (
              <div className="ml-8 space-y-3 pl-3 border-l-2 border-border">
                {comment.replies.map((reply: any) => (
                  <div key={reply.id} className="border border-border p-3 rounded-xl bg-muted/20 shadow-2xs">
                    <div className="flex items-start gap-2.5">
                      <div className="w-6 h-6 rounded-full bg-primary/15 border border-primary/25 flex items-center justify-center text-[10px] font-semibold text-primary shrink-0">
                        {reply.author?.username?.[0]?.toUpperCase() || 'U'}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-foreground">{reply.author?.username || 'Unknown'}</span>
                          <span className="text-[11px] text-muted-foreground">
                            {format(new Date(reply.createdAt), 'MMM d, h:mm a')}
                          </span>
                        </div>
                        <div className="mt-1 text-sm text-foreground/90">
                          <TiptapEditor value={reply.body} onChange={() => {}} editable={false} />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

        {comments.length === 0 && (
          <div className="text-muted-foreground text-xs py-6 text-center border border-dashed border-border rounded-xl">
            No comments yet. Start the conversation below.
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-border">
        <h4 className="text-xs font-medium text-foreground/90 mb-2 mt-3">Leave a comment</h4>
        <form onSubmit={(e) => handleSubmit(e)} className="border border-border rounded-xl bg-muted/20 p-3 shadow-2xs focus-within:border-primary/50 transition-colors">
          <TiptapEditor value={replyTo === null ? body : null} onChange={replyTo === null ? setBody : () => {}} />
          <div className="mt-3 flex justify-end">
            <button 
              type="submit" 
              disabled={loading || !body || replyTo !== null} 
              className="px-4 py-2 bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] rounded-lg text-xs font-semibold disabled:opacity-50 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {loading && replyTo === null ? "Posting..." : "Post Comment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

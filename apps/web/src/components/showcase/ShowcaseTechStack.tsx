export function ShowcaseTechStack({ techStack }: { techStack: string[] }) {
  if (techStack.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="showcase-tech-heading" className="flex flex-col gap-3">
      <h2
        id="showcase-tech-heading"
        className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
      >
        Tech stack
      </h2>

      <div className="flex flex-wrap gap-2">
        {techStack.map((tech) => (
          <span
            key={tech}
            className="px-2.5 py-1 rounded-md text-xs font-medium bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-800"
          >
            {tech}
          </span>
        ))}
      </div>
    </section>
  );
}

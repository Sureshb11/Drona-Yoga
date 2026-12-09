interface IssueList {
  issues: readonly { path: readonly PropertyKey[]; message: string }[];
}

/** First error message per field from a Zod error, for inline form errors. */
export function fieldErrors(error: IssueList | undefined): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error?.issues ?? []) {
    const key = String(issue.path[0] ?? "form");
    errors[key] ??= issue.message;
  }
  return errors;
}

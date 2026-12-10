export class GitloreError extends Error {
  public code: string;
  public status: number;
  public details?: unknown;

  constructor(code: string, status: number, message: string, details?: unknown) {
    super(message);
    this.name = "GitloreError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export const Errors = {
  repoNotFound: (owner: string, repo: string) =>
    new GitloreError("REPO_NOT_FOUND", 404, `Repository ${owner}/${repo} not found or is private`),
  invalidInput: (msg: string) =>
    new GitloreError("INVALID_INPUT", 400, msg),
  inferenceFailure: (msg: string) =>
    new GitloreError("INFERENCE_FAILED", 502, msg),
  validationFailure: (msg: string) =>
    new GitloreError("VALIDATION_FAILED", 422, msg),
  githubFailure: (msg: string) =>
    new GitloreError("GITHUB_FAILED", 502, msg),
  configMissing: (msg: string) =>
    new GitloreError("CONFIG_MISSING", 503, msg),
} as const;

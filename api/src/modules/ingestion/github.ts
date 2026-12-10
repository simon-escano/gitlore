import { Errors } from "../../lib/errors";
import type { AppConfig } from "../../lib/config";
import type { GitHubRepoResponse, GitHubTreeResponse } from "./types";

/**
 * Set once GitHub rejects GITHUB_PAT (401: expired or revoked). After that, this
 * isolate stops sending the token and uses unauthenticated requests, so a dead
 * token degrades to the public rate limit instead of failing every run.
 */
let patRejected = false;

function headers(config: AppConfig, accept = "application/vnd.github.v3+json"): Record<string, string> {
  const h: Record<string, string> = {
    Accept: accept,
    "User-Agent": "gitlore/1.1",
  };
  if (config.github.pat && !patRejected) {
    h["Authorization"] = `Bearer ${config.github.pat}`;
  }
  return h;
}

async function ghFetch(url: string, config: AppConfig, accept?: string): Promise<Response> {
  const h = headers(config, accept);
  const res = await fetch(url, { headers: h });
  if (res.status === 401 && h["Authorization"]) {
    if (!patRejected) console.warn("[github] GITHUB_PAT was rejected (401). Retrying without it; replace the secret.");
    patRejected = true;
    return fetch(url, { headers: headers(config, accept) });
  }
  return res;
}

function rateLimitMessage(res: Response, what: string): string {
  const reset = res.headers.get("x-ratelimit-reset");
  const when = reset ? ` It resets at ${new Date(Number(reset) * 1000).toISOString()}.` : "";
  const tokenHint = patRejected
    ? " The GITHUB_PAT secret was rejected (expired or revoked), so requests are unauthenticated; set a new one."
    : " Set a GITHUB_PAT secret to raise the limit.";
  return `GitHub rate limit hit while ${what}.${when}${tokenHint}`;
}

export async function fetchRepoMeta(
  owner: string,
  repo: string,
  config: AppConfig
): Promise<GitHubRepoResponse> {
  const res = await ghFetch(`${config.github.apiBase}/repos/${owner}/${repo}`, config);

  if (res.status === 404) throw Errors.repoNotFound(owner, repo);
  if (res.status === 403 || res.status === 429) throw Errors.githubFailure(rateLimitMessage(res, "fetching repo metadata"));
  if (!res.ok) throw Errors.githubFailure(`GitHub API error ${res.status} while fetching ${owner}/${repo}`);

  return res.json() as Promise<GitHubRepoResponse>;
}

export async function fetchReadme(owner: string, repo: string, config: AppConfig): Promise<string> {
  const res = await ghFetch(
    `${config.github.apiBase}/repos/${owner}/${repo}/readme`,
    config,
    "application/vnd.github.v3.raw"
  );

  if (res.status === 404) return "No README found.";
  if (!res.ok) return "Failed to fetch README.";

  return res.text();
}

export async function fetchFileTree(
  owner: string,
  repo: string,
  branch: string,
  config: AppConfig
): Promise<GitHubTreeResponse> {
  const res = await ghFetch(
    `${config.github.apiBase}/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`,
    config
  );

  if (res.status === 403 || res.status === 429) throw Errors.githubFailure(rateLimitMessage(res, "fetching the file tree"));
  if (!res.ok) throw Errors.githubFailure(`Failed to fetch file tree: ${res.status}`);

  return res.json() as Promise<GitHubTreeResponse>;
}

export async function fetchFileContent(
  owner: string,
  repo: string,
  path: string,
  config: AppConfig
): Promise<string> {
  const res = await ghFetch(
    `${config.github.apiBase}/repos/${owner}/${repo}/contents/${path}`,
    config,
    "application/vnd.github.v3.raw"
  );

  if (!res.ok) return "";
  return res.text();
}

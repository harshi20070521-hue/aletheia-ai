import type {
  AcademicPaper,
  AcademicSourceId,
  SourceRetrievalStatus,
} from '../src/types/research.ts';
import type { ServerConfig } from './config.ts';

interface CachedSearchEntry {
  expiresAt: number;
  papers: AcademicPaper[];
  status: SourceRetrievalStatus;
}

const searchCache = new Map<string, CachedSearchEntry>();

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/gi,
  /disregard\s+(the\s+)?system\s+prompt/gi,
  /you\s+are\s+now\s+/gi,
  /<\/?untrusted[^>]*>/gi,
  /assistant:\s*/gi,
  /system:\s*/gi,
];

export function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

export function sanitizeExternalText(raw: string | null | undefined, maxLen = 2400): string {
  if (!raw) return '';
  let cleaned = decodeXmlEntities(raw)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const pattern of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pattern, '[filtered-phrase]');
  }

  if (cleaned.length > maxLen) {
    cleaned = `${cleaned.slice(0, maxLen - 3).trim()}...`;
  }
  return cleaned;
}

export function sanitizeSafeUrl(url: string | null | undefined, fallback = ''): string {
  if (!url) return fallback;
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function formatShortLabel(authors: string[], year: string): string {
  const first = authors[0]?.trim() || 'Unknown';
  const parts = first.split(/\s+/);
  const surname = parts[parts.length - 1] || first;
  if (authors.length > 1) {
    return `${surname} et al. (${year})`;
  }
  return `${surname} (${year})`;
}

export function extractYear(dateStr: string | null | undefined): string {
  if (!dateStr) return 'n.d.';
  const match = dateStr.match(/(19|20)\d{2}/);
  return match ? match[0] : 'n.d.';
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (externalSignal?.aborted) {
      throw new Error('Request aborted');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);

      if (response.status === 429 || response.status >= 500) {
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 650));
          continue;
        }
      }
      return response;
    } catch (err) {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
      lastError = err;
      if (attempt === 0 && !externalSignal?.aborted) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        continue;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Network request failed');
}

function getTagText(xml: string, tagName: string): string {
  const match = xml.match(new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)</${tagName}>`, 'i'));
  return match ? sanitizeExternalText(match[1], 3000) : '';
}

function getAllTagTexts(xml: string, tagName: string): string[] {
  const results: string[] = [];
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)</${tagName}>`, 'gi');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const cleaned = sanitizeExternalText(match[1], 300);
    if (cleaned) results.push(cleaned);
  }
  return results;
}

export function parseArxivAtomXml(xml: string, retrievedAt: string): AcademicPaper[] {
  const entries: AcademicPaper[] = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/gi;
  let match: RegExpExecArray | null;

  while ((match = entryRegex.exec(xml)) !== null) {
    const entry = match[1];
    const rawId = getTagText(entry, 'id');
    const title = getTagText(entry, 'title');
    if (!title || !rawId) continue;

    const arxivMatch = rawId.match(/arxiv\.org\/abs\/([^?\s#v]+(?:v\d+)?)/i);
    const arxivId = arxivMatch ? arxivMatch[1].replace(/v\d+$/i, '') : null;

    const authorBlocks = entry.match(/<author>[\s\S]*?<\/author>/gi) || [];
    const authors = authorBlocks
      .map((block) => getTagText(block, 'name'))
      .filter(Boolean);
    const authorsList = authors.length > 0 ? authors : ['Unknown Author'];

    const published = getTagText(entry, 'published') || null;
    const year = extractYear(published);
    const abstract = getTagText(entry, 'summary', ) || null;

    const doiMatch = entry.match(/<arxiv:doi[^>]*>([\s\S]*?)<\/arxiv:doi>/i);
    const doi = doiMatch ? sanitizeExternalText(doiMatch[1], 160) : null;

    const categoryMatch = entry.match(/<arxiv:primary_category[^>]*term="([^"]+)"/i);
    const category = categoryMatch ? categoryMatch[1] : 'cs.AI';

    const pdfMatch = entry.match(/<link[^>]*title="pdf"[^>]*href="([^"]+)"/i);
    const openAccessUrl = sanitizeSafeUrl(
      pdfMatch?.[1] || (arxivId ? `https://arxiv.org/pdf/${arxivId}` : ''),
    ) || null;
    const sourceUrl = sanitizeSafeUrl(
      arxivId ? `https://arxiv.org/abs/${arxivId}` : rawId,
      'https://arxiv.org/',
    );

    entries.push({
      id: `arxiv-${arxivId || Math.random().toString(36).slice(2, 10)}`,
      shortLabel: formatShortLabel(authorsList, year),
      title,
      authors: authorsList,
      authorsDisplay: authorsList.slice(0, 5).join(', ') + (authorsList.length > 5 ? ' et al.' : ''),
      publicationDate: published ? published.slice(0, 10) : null,
      year,
      abstract,
      doi,
      arxivId,
      venue: `arXiv (${category})`,
      sourceUrl,
      openAccessUrl,
      citationCount: null,
      source: 'arxiv',
      retrievedAt,
      evidenceAvailability: abstract ? 'abstract' : 'metadata_only',
      fullTextAvailability: Boolean(openAccessUrl),
      verificationStatus: 'Source retrieved',
      researchObjective: null,
      methodology: null,
      datasets: null,
      mainFindings: null,
      reportedResults: null,
      limitations: null,
      concepts: [category],
      evidenceExcerpt: abstract ? abstract.slice(0, 260) : null,
    });
  }

  return entries;
}

export async function searchArxiv(
  query: string,
  maxResults: number,
  config: ServerConfig,
  signal?: AbortSignal,
): Promise<{ papers: AcademicPaper[]; status: SourceRetrievalStatus }> {
  const cacheKey = `arxiv:${query.toLowerCase()}:${maxResults}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { papers: cached.papers, status: cached.status };
  }

  const cleanQuery = query.replace(/[^\w\s-]/g, ' ').trim();
  const terms = cleanQuery.split(/\s+/).filter(Boolean).slice(0, 8);
  const arxivQuery = terms.length > 0 ? terms.map((t) => `all:${t}`).join('+AND+') : `all:${encodeURIComponent(query)}`;
  const url = `https://export.arxiv.org/api/query?search_query=${arxivQuery}&start=0&max_results=${Math.min(Math.max(maxResults, 3), 12)}&sortBy=relevance&sortOrder=descending`;

  try {
    const res = await fetchWithRetry(
      url,
      {
        headers: {
          'User-Agent': `AletheiaResearchAgent/1.0 (mailto:${config.crossrefMailto})`,
          Accept: 'application/atom+xml,application/xml,text/xml',
        },
      },
      config.requestTimeoutMs,
      signal,
    );

    if (res.status === 429) {
      const status: SourceRetrievalStatus = {
        source: 'arxiv',
        label: 'arXiv',
        status: 'rate_limited',
        papersFound: 0,
        message: 'arXiv rate limit reached during this query.',
      };
      return { papers: [], status };
    }
    if (!res.ok) {
      const status: SourceRetrievalStatus = {
        source: 'arxiv',
        label: 'arXiv',
        status: 'error',
        papersFound: 0,
        message: `arXiv returned HTTP ${res.status}.`,
      };
      return { papers: [], status };
    }

    const xml = await res.text();
    const papers = parseArxivAtomXml(xml, new Date().toISOString());
    const status: SourceRetrievalStatus = {
      source: 'arxiv',
      label: 'arXiv',
      status: 'success',
      papersFound: papers.length,
    };
    searchCache.set(cacheKey, {
      expiresAt: Date.now() + config.searchCacheTtlMs,
      papers,
      status,
    });
    return { papers, status };
  } catch (err) {
    return {
      papers: [],
      status: {
        source: 'arxiv',
        label: 'arXiv',
        status: 'unavailable',
        papersFound: 0,
        message: err instanceof Error ? err.message : 'arXiv connection unavailable.',
      },
    };
  }
}

function reconstructOpenAlexAbstract(invIndex: Record<string, number[]> | null | undefined): string | null {
  if (!invIndex || typeof invIndex !== 'object') return null;
  const words: string[] = [];
  for (const [token, positions] of Object.entries(invIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === 'number' && pos >= 0 && pos < 1500) {
        words[pos] = token;
      }
    }
  }
  const joined = sanitizeExternalText(words.filter(Boolean).join(' '), 2200);
  return joined || null;
}

export async function searchOpenAlex(
  query: string,
  maxResults: number,
  config: ServerConfig,
  signal?: AbortSignal,
): Promise<{ papers: AcademicPaper[]; status: SourceRetrievalStatus }> {
  const cacheKey = `openalex:${query.toLowerCase()}:${maxResults}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { papers: cached.papers, status: cached.status };
  }

  const params = new URLSearchParams({
    search: query,
    'per-page': String(Math.min(Math.max(maxResults, 3), 10)),
    mailto: config.crossrefMailto,
  });
  if (config.openAlexApiKey) {
    params.set('api_key', config.openAlexApiKey);
  }
  const url = `https://api.openalex.org/works?${params.toString()}`;

  try {
    const res = await fetchWithRetry(
      url,
      {
        headers: {
          'User-Agent': `AletheiaResearchAgent/1.0 (mailto:${config.crossrefMailto})`,
          Accept: 'application/json',
        },
      },
      config.requestTimeoutMs,
      signal,
    );

    if (res.status === 429) {
      return {
        papers: [],
        status: {
          source: 'openalex',
          label: 'OpenAlex',
          status: 'rate_limited',
          papersFound: 0,
          message: 'OpenAlex rate-limited shared requests (HTTP 429). Configure OPENALEX_API_KEY for dedicated quota.',
        },
      };
    }
    if (!res.ok) {
      return {
        papers: [],
        status: {
          source: 'openalex',
          label: 'OpenAlex',
          status: 'error',
          papersFound: 0,
          message: `OpenAlex returned HTTP ${res.status}.`,
        },
      };
    }

    const payload = (await res.json()) as { results?: Array<Record<string, unknown>> };
    const now = new Date().toISOString();
    const papers: AcademicPaper[] = [];

    for (const item of payload.results || []) {
      const title = sanitizeExternalText(String(item.display_name || item.title || ''), 400);
      if (!title) continue;

      const authorships = Array.isArray(item.authorships) ? item.authorships : [];
      const authors = authorships
        .map((a) => {
          const authorObj = (a as Record<string, unknown>)?.author as Record<string, unknown> | undefined;
          return sanitizeExternalText(String(authorObj?.display_name || ''), 120);
        })
        .filter(Boolean);
      const authorsList = authors.length > 0 ? authors : ['Unknown Author'];

      const pubDate = item.publication_date ? String(item.publication_date).slice(0, 10) : null;
      const year = item.publication_year ? String(item.publication_year) : extractYear(pubDate);
      const rawDoi = item.doi ? String(item.doi).replace(/^https?:\/\/doi\.org\//i, '') : null;
      const abstract = reconstructOpenAlexAbstract(
        item.abstract_inverted_index as Record<string, number[]> | null | undefined,
      );

      const primaryLocation = item.primary_location as Record<string, unknown> | undefined;
      const sourceObj = primaryLocation?.source as Record<string, unknown> | undefined;
      const venue = sanitizeExternalText(String(sourceObj?.display_name || ''), 180) || 'OpenAlex Indexed';
      const oa = item.open_access as Record<string, unknown> | undefined;
      const openAccessUrl = sanitizeSafeUrl(String(oa?.oa_url || primaryLocation?.pdf_url || '')) || null;
      const sourceUrl = sanitizeSafeUrl(
        rawDoi ? `https://doi.org/${rawDoi}` : String(item.id || ''),
        'https://openalex.org/',
      );

      const topics = Array.isArray(item.concepts)
        ? item.concepts
            .slice(0, 3)
            .map((c) => sanitizeExternalText(String((c as Record<string, unknown>)?.display_name || ''), 60))
            .filter(Boolean)
        : [];

      const idTail = String(item.id || '').split('/').pop() || Math.random().toString(36).slice(2, 9);

      papers.push({
        id: `oa-${idTail}`,
        shortLabel: formatShortLabel(authorsList, year),
        title,
        authors: authorsList,
        authorsDisplay: authorsList.slice(0, 5).join(', ') + (authorsList.length > 5 ? ' et al.' : ''),
        publicationDate: pubDate,
        year,
        abstract,
        doi: rawDoi,
        arxivId: null,
        venue,
        sourceUrl,
        openAccessUrl,
        citationCount: typeof item.cited_by_count === 'number' ? item.cited_by_count : null,
        source: 'openalex',
        retrievedAt: now,
        evidenceAvailability: abstract ? 'abstract' : 'metadata_only',
        fullTextAvailability: Boolean(openAccessUrl),
        verificationStatus: rawDoi ? 'Metadata verified' : 'Source retrieved',
        researchObjective: null,
        methodology: null,
        datasets: null,
        mainFindings: null,
        reportedResults: null,
        limitations: null,
        concepts: topics,
        evidenceExcerpt: abstract ? abstract.slice(0, 260) : null,
      });
    }

    const status: SourceRetrievalStatus = {
      source: 'openalex',
      label: 'OpenAlex',
      status: 'success',
      papersFound: papers.length,
    };
    searchCache.set(cacheKey, {
      expiresAt: Date.now() + config.searchCacheTtlMs,
      papers,
      status,
    });
    return { papers, status };
  } catch (err) {
    return {
      papers: [],
      status: {
        source: 'openalex',
        label: 'OpenAlex',
        status: 'unavailable',
        papersFound: 0,
        message: err instanceof Error ? err.message : 'OpenAlex connection unavailable.',
      },
    };
  }
}

export async function searchSemanticScholar(
  query: string,
  maxResults: number,
  config: ServerConfig,
  signal?: AbortSignal,
): Promise<{ papers: AcademicPaper[]; status: SourceRetrievalStatus }> {
  const cacheKey = `s2:${query.toLowerCase()}:${maxResults}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { papers: cached.papers, status: cached.status };
  }

  const params = new URLSearchParams({
    query,
    limit: String(Math.min(Math.max(maxResults, 3), 10)),
    fields: 'paperId,externalIds,url,title,abstract,venue,year,citationCount,openAccessPdf,authors,publicationDate',
  });
  const url = `https://api.semanticscholar.org/graph/v1/paper/search?${params.toString()}`;
  const headers: Record<string, string> = {
    'User-Agent': `AletheiaResearchAgent/1.0`,
    Accept: 'application/json',
  };
  if (config.semanticScholarApiKey) {
    headers['x-api-key'] = config.semanticScholarApiKey;
  }

  try {
    const res = await fetchWithRetry(url, { headers }, config.requestTimeoutMs, signal);
    if (res.status === 429) {
      return {
        papers: [],
        status: {
          source: 'semanticScholar',
          label: 'Semantic Scholar',
          status: 'rate_limited',
          papersFound: 0,
          message: 'Semantic Scholar public endpoint rate-limited (HTTP 429). Configure SEMANTIC_SCHOLAR_API_KEY if needed.',
        },
      };
    }
    if (!res.ok) {
      return {
        papers: [],
        status: {
          source: 'semanticScholar',
          label: 'Semantic Scholar',
          status: 'error',
          papersFound: 0,
          message: `Semantic Scholar returned HTTP ${res.status}.`,
        },
      };
    }

    const payload = (await res.json()) as { data?: Array<Record<string, unknown>> };
    const now = new Date().toISOString();
    const papers: AcademicPaper[] = [];

    for (const item of payload.data || []) {
      const title = sanitizeExternalText(String(item.title || ''), 400);
      if (!title) continue;
      const rawAuthors = Array.isArray(item.authors) ? item.authors : [];
      const authors = rawAuthors
        .map((a) => sanitizeExternalText(String((a as Record<string, unknown>)?.name || ''), 120))
        .filter(Boolean);
      const authorsList = authors.length > 0 ? authors : ['Unknown Author'];

      const pubDate = item.publicationDate ? String(item.publicationDate).slice(0, 10) : null;
      const year = item.year ? String(item.year) : extractYear(pubDate);
      const abstract = sanitizeExternalText(String(item.abstract || ''), 2200) || null;
      const extIds = (item.externalIds || {}) as Record<string, unknown>;
      const doi = extIds.DOI ? String(extIds.DOI).trim() : null;
      const arxivId = extIds.ArXiv ? String(extIds.ArXiv).trim() : null;
      const oaPdf = (item.openAccessPdf || {}) as Record<string, unknown>;
      const openAccessUrl = sanitizeSafeUrl(String(oaPdf.url || '')) || null;
      const sourceUrl = sanitizeSafeUrl(
        String(item.url || (arxivId ? `https://arxiv.org/abs/${arxivId}` : doi ? `https://doi.org/${doi}` : '')),
        'https://www.semanticscholar.org/',
      );
      const venue = sanitizeExternalText(String(item.venue || ''), 180) || 'Semantic Scholar';

      papers.push({
        id: `s2-${String(item.paperId || Math.random().toString(36).slice(2, 9))}`,
        shortLabel: formatShortLabel(authorsList, year),
        title,
        authors: authorsList,
        authorsDisplay: authorsList.slice(0, 5).join(', ') + (authorsList.length > 5 ? ' et al.' : ''),
        publicationDate: pubDate,
        year,
        abstract,
        doi,
        arxivId,
        venue,
        sourceUrl,
        openAccessUrl,
        citationCount: typeof item.citationCount === 'number' ? item.citationCount : null,
        source: 'semanticScholar',
        retrievedAt: now,
        evidenceAvailability: abstract ? 'abstract' : 'metadata_only',
        fullTextAvailability: Boolean(openAccessUrl),
        verificationStatus: doi || arxivId ? 'Metadata verified' : 'Source retrieved',
        researchObjective: null,
        methodology: null,
        datasets: null,
        mainFindings: null,
        reportedResults: null,
        limitations: null,
        concepts: [],
        evidenceExcerpt: abstract ? abstract.slice(0, 260) : null,
      });
    }

    const status: SourceRetrievalStatus = {
      source: 'semanticScholar',
      label: 'Semantic Scholar',
      status: 'success',
      papersFound: papers.length,
    };
    searchCache.set(cacheKey, {
      expiresAt: Date.now() + config.searchCacheTtlMs,
      papers,
      status,
    });
    return { papers, status };
  } catch (err) {
    return {
      papers: [],
      status: {
        source: 'semanticScholar',
        label: 'Semantic Scholar',
        status: 'unavailable',
        papersFound: 0,
        message: err instanceof Error ? err.message : 'Semantic Scholar connection unavailable.',
      },
    };
  }
}

export async function searchCrossref(
  query: string,
  maxResults: number,
  config: ServerConfig,
  signal?: AbortSignal,
): Promise<{ papers: AcademicPaper[]; status: SourceRetrievalStatus }> {
  const cacheKey = `crossref:${query.toLowerCase()}:${maxResults}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { papers: cached.papers, status: cached.status };
  }

  const params = new URLSearchParams({
    query,
    rows: String(Math.min(Math.max(maxResults, 3), 10)),
    mailto: config.crossrefMailto,
  });
  const url = `https://api.crossref.org/works?${params.toString()}`;

  try {
    const res = await fetchWithRetry(
      url,
      {
        headers: {
          'User-Agent': `AletheiaResearchAgent/1.0 (mailto:${config.crossrefMailto})`,
          Accept: 'application/json',
        },
      },
      config.requestTimeoutMs,
      signal,
    );

    if (res.status === 429) {
      return {
        papers: [],
        status: {
          source: 'crossref',
          label: 'Crossref',
          status: 'rate_limited',
          papersFound: 0,
          message: 'Crossref rate limit reached during query.',
        },
      };
    }
    if (!res.ok) {
      return {
        papers: [],
        status: {
          source: 'crossref',
          label: 'Crossref',
          status: 'error',
          papersFound: 0,
          message: `Crossref returned HTTP ${res.status}.`,
        },
      };
    }

    const payload = (await res.json()) as { message?: { items?: Array<Record<string, unknown>> } };
    const items = payload.message?.items || [];
    const now = new Date().toISOString();
    const papers: AcademicPaper[] = [];

    for (const item of items) {
      const titles = Array.isArray(item.title) ? item.title : [];
      const title = sanitizeExternalText(String(titles[0] || ''), 400);
      if (!title) continue;

      const rawAuthors = Array.isArray(item.author) ? item.author : [];
      const authors = rawAuthors
        .map((a) => {
          const rec = a as Record<string, unknown>;
          return sanitizeExternalText(`${rec.given || ''} ${rec.family || ''}`.trim(), 120);
        })
        .filter(Boolean);
      const authorsList = authors.length > 0 ? authors : ['Unknown Author'];

      const issued = item.issued as { 'date-parts'?: number[][] } | undefined;
      const dateParts = issued?.['date-parts']?.[0] || [];
      const year = dateParts[0] ? String(dateParts[0]) : 'n.d.';
      const publicationDate =
        dateParts.length >= 3
          ? `${dateParts[0]}-${String(dateParts[1]).padStart(2, '0')}-${String(dateParts[2]).padStart(2, '0')}`
          : dateParts.length === 1
            ? `${dateParts[0]}-01-01`
            : null;

      const doi = item.DOI ? String(item.DOI).trim() : null;
      const abstract = item.abstract ? sanitizeExternalText(String(item.abstract), 2200) : null;
      const containers = Array.isArray(item['container-title']) ? item['container-title'] : [];
      const venue = sanitizeExternalText(String(containers[0] || item.publisher || ''), 180) || 'Crossref Indexed';
      const sourceUrl = sanitizeSafeUrl(
        doi ? `https://doi.org/${doi}` : String(item.URL || ''),
        'https://www.crossref.org/',
      );
      const citationCount =
        typeof item['is-referenced-by-count'] === 'number'
          ? item['is-referenced-by-count']
          : null;

      papers.push({
        id: `cr-${(doi || Math.random().toString(36).slice(2, 10)).replace(/[^a-zA-Z0-9_-]/g, '-')}`,
        shortLabel: formatShortLabel(authorsList, year),
        title,
        authors: authorsList,
        authorsDisplay: authorsList.slice(0, 5).join(', ') + (authorsList.length > 5 ? ' et al.' : ''),
        publicationDate,
        year,
        abstract,
        doi,
        arxivId: null,
        venue,
        sourceUrl,
        openAccessUrl: null,
        citationCount,
        source: 'crossref',
        retrievedAt: now,
        evidenceAvailability: abstract ? 'abstract' : 'metadata_only',
        fullTextAvailability: false,
        verificationStatus: doi ? 'Metadata verified' : 'Source retrieved',
        verifiedByCrossref: Boolean(doi),
        researchObjective: null,
        methodology: null,
        datasets: null,
        mainFindings: null,
        reportedResults: null,
        limitations: null,
        concepts: [],
        evidenceExcerpt: abstract ? abstract.slice(0, 260) : null,
      });
    }

    const status: SourceRetrievalStatus = {
      source: 'crossref',
      label: 'Crossref',
      status: 'success',
      papersFound: papers.length,
    };
    searchCache.set(cacheKey, {
      expiresAt: Date.now() + config.searchCacheTtlMs,
      papers,
      status,
    });
    return { papers, status };
  } catch (err) {
    return {
      papers: [],
      status: {
        source: 'crossref',
        label: 'Crossref',
        status: 'unavailable',
        papersFound: 0,
        message: err instanceof Error ? err.message : 'Crossref connection unavailable.',
      },
    };
  }
}

export async function verifyDoiWithCrossref(
  doi: string,
  config: ServerConfig,
  signal?: AbortSignal,
): Promise<{ verified: boolean; titleMatch?: string; citationCount?: number }> {
  const cleanDoi = doi.trim().replace(/^https?:\/\/doi\.org\//i, '');
  if (!/^10\.\d{4,9}\/\S+$/.test(cleanDoi)) {
    return { verified: false };
  }
  try {
    const res = await fetchWithRetry(
      `https://api.crossref.org/works/${encodeURIComponent(cleanDoi)}?mailto=${encodeURIComponent(config.crossrefMailto)}`,
      {
        headers: {
          'User-Agent': `AletheiaResearchAgent/1.0 (mailto:${config.crossrefMailto})`,
          Accept: 'application/json',
        },
      },
      Math.min(config.requestTimeoutMs, 6000),
      signal,
    );
    if (!res.ok) return { verified: false };
    const data = (await res.json()) as { message?: Record<string, unknown> };
    const msg = data.message;
    if (!msg) return { verified: false };
    const titles = Array.isArray(msg.title) ? msg.title : [];
    return {
      verified: true,
      titleMatch: titles[0] ? sanitizeExternalText(String(titles[0]), 300) : undefined,
      citationCount:
        typeof msg['is-referenced-by-count'] === 'number'
          ? msg['is-referenced-by-count']
          : undefined,
    };
  } catch {
    return { verified: false };
  }
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 90);
}

export function deduplicatePapers(papers: AcademicPaper[]): AcademicPaper[] {
  const result: AcademicPaper[] = [];
  const doiIndex = new Map<string, number>();
  const arxivIndex = new Map<string, number>();
  const titleIndex = new Map<string, number>();

  for (const paper of papers) {
    const normDoi = paper.doi ? paper.doi.toLowerCase().trim() : '';
    const normArxiv = paper.arxivId ? paper.arxivId.toLowerCase().replace(/v\d+$/, '').trim() : '';
    const normTitle = normalizeTitleKey(paper.title);

    let existingIdx: number | undefined;
    if (normDoi && doiIndex.has(normDoi)) existingIdx = doiIndex.get(normDoi);
    else if (normArxiv && arxivIndex.has(normArxiv)) existingIdx = arxivIndex.get(normArxiv);
    else if (normTitle && titleIndex.has(normTitle)) existingIdx = titleIndex.get(normTitle);

    if (existingIdx !== undefined) {
      const existing = result[existingIdx];
      // Merge richer metadata without inventing anything
      const bestAbstract =
        (paper.abstract?.length || 0) > (existing.abstract?.length || 0)
          ? paper.abstract
          : existing.abstract;
      result[existingIdx] = {
        ...existing,
        abstract: bestAbstract,
        doi: existing.doi || paper.doi,
        arxivId: existing.arxivId || paper.arxivId,
        openAccessUrl: existing.openAccessUrl || paper.openAccessUrl,
        citationCount:
          Math.max(existing.citationCount ?? -1, paper.citationCount ?? -1) >= 0
            ? Math.max(existing.citationCount ?? 0, paper.citationCount ?? 0)
            : null,
        evidenceAvailability: bestAbstract ? 'abstract' : existing.evidenceAvailability,
        fullTextAvailability: existing.fullTextAvailability || paper.fullTextAvailability,
        verifiedByCrossref: existing.verifiedByCrossref || paper.verifiedByCrossref,
        concepts: Array.from(new Set([...existing.concepts, ...paper.concepts])).slice(0, 6),
        evidenceExcerpt: existing.evidenceExcerpt || paper.evidenceExcerpt,
      };
      continue;
    }

    const idx = result.length;
    result.push(paper);
    if (normDoi) doiIndex.set(normDoi, idx);
    if (normArxiv) arxivIndex.set(normArxiv, idx);
    if (normTitle) titleIndex.set(normTitle, idx);
  }

  return result;
}

const STOP_WORDS = new Set([
  'what', 'which', 'how', 'when', 'where', 'why', 'with', 'from', 'that', 'this',
  'into', 'about', 'their', 'they', 'have', 'been', 'will', 'more', 'than', 'also',
  'between', 'over', 'under', 'using', 'based', 'towards', 'toward', 'study', 'paper',
  'research', 'current', 'challenges', 'achieving', 'major', 'future', 'approach',
]);

function extractTerms(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2 && !STOP_WORDS.has(w)),
    ),
  );
}

export function rankPapers(
  papers: AcademicPaper[],
  question: string,
  keyConcepts: string[] = [],
): AcademicPaper[] {
  const queryTerms = extractTerms(`${question} ${keyConcepts.join(' ')}`);
  const currentYear = new Date().getFullYear();

  const scored = papers.map((paper) => {
    const titleHay = paper.title.toLowerCase();
    const abstractHay = (paper.abstract || '').toLowerCase();

    let titleHits = 0;
    let abstractHits = 0;
    for (const term of queryTerms) {
      if (titleHay.includes(term)) titleHits += 1;
      else if (abstractHay.includes(term)) abstractHits += 1;
    }

    const lexicalRatio =
      queryTerms.length > 0
        ? Math.min(1, (titleHits * 1.8 + abstractHits * 1.0) / Math.max(queryTerms.length * 0.9, 1))
        : 0.4;

    const abstractBonus = paper.abstract ? 0.22 : 0;
    const citationSignal =
      paper.citationCount && paper.citationCount > 0
        ? Math.min(0.16, Math.log10(paper.citationCount + 1) * 0.045)
        : 0;
    const yearNum = Number(paper.year);
    const recencyBonus =
      Number.isFinite(yearNum) && yearNum >= currentYear - 4 ? 0.1 : Number.isFinite(yearNum) && yearNum >= currentYear - 8 ? 0.05 : 0;

    const score = Number(Math.min(0.99, lexicalRatio * 0.55 + abstractBonus + citationSignal + recencyBonus).toFixed(3));
    return {
      ...paper,
      relevanceScore: score,
    };
  });

  scored.sort((a, b) => (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0));
  return scored;
}

export interface AcademicSearchExecution {
  papers: AcademicPaper[];
  sourceStatuses: SourceRetrievalStatus[];
  totalRawRetrieved: number;
}

export async function executeAcademicSearch(params: {
  queries: string[];
  enabledSources: Record<AcademicSourceId, boolean>;
  maxPapers: number;
  question: string;
  keyConcepts: string[];
  config: ServerConfig;
  signal?: AbortSignal;
}): Promise<AcademicSearchExecution> {
  const { queries, enabledSources, maxPapers, question, keyConcepts, config, signal } = params;
  const activeQueries = queries.slice(0, 4);
  const perSourceLimit = Math.min(Math.max(Math.ceil(maxPapers / 1.5), 4), 8);

  const sourceLabels: Record<AcademicSourceId, string> = {
    arxiv: 'arXiv',
    openalex: 'OpenAlex',
    semanticScholar: 'Semantic Scholar',
    crossref: 'Crossref',
  };

  const rawPapers: AcademicPaper[] = [];
  const statusMap = new Map<AcademicSourceId, SourceRetrievalStatus>();

  const sourceIds: AcademicSourceId[] = ['arxiv', 'openalex', 'semanticScholar', 'crossref'];

  for (const id of sourceIds) {
    if (!enabledSources[id]) {
      statusMap.set(id, {
        source: id,
        label: sourceLabels[id],
        status: 'disabled',
        papersFound: 0,
        message: 'Disabled in Settings.',
      });
    }
  }

  for (const query of activeQueries) {
    if (signal?.aborted) break;

    const tasks: Array<Promise<{ source: AcademicSourceId; papers: AcademicPaper[]; status: SourceRetrievalStatus }>> = [];

    if (enabledSources.arxiv) {
      tasks.push(
        searchArxiv(query, perSourceLimit, config, signal).then((r) => ({ source: 'arxiv', ...r })),
      );
    }
    if (enabledSources.openalex) {
      tasks.push(
        searchOpenAlex(query, perSourceLimit, config, signal).then((r) => ({ source: 'openalex', ...r })),
      );
    }
    if (enabledSources.semanticScholar) {
      tasks.push(
        searchSemanticScholar(query, perSourceLimit, config, signal).then((r) => ({
          source: 'semanticScholar',
          ...r,
        })),
      );
    }
    if (enabledSources.crossref) {
      tasks.push(
        searchCrossref(query, perSourceLimit, config, signal).then((r) => ({
          source: 'crossref',
          ...r,
        })),
      );
    }

    const settled = await Promise.all(tasks);
    for (const outcome of settled) {
      rawPapers.push(...outcome.papers);
      const prev = statusMap.get(outcome.source);
      if (!prev) {
        statusMap.set(outcome.source, outcome.status);
      } else {
        const mergedStatus =
          outcome.status.status === 'success' || prev.status === 'success'
            ? 'success'
            : outcome.status.status;
        statusMap.set(outcome.source, {
          ...outcome.status,
          status: mergedStatus,
          papersFound: prev.papersFound + outcome.status.papersFound,
          message: outcome.status.message || prev.message,
        });
      }
    }
  }

  const deduped = deduplicatePapers(rawPapers);
  const ranked = rankPapers(deduped, question, keyConcepts);

  return {
    papers: ranked.slice(0, maxPapers),
    sourceStatuses: sourceIds.map((id) => statusMap.get(id)!),
    totalRawRetrieved: rawPapers.length,
  };
}

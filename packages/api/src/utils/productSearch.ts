export interface ProductSearchFields {
  name: string;
  tags?: string[];
}

export function normalizeSearchText(value: string): string {
  return value.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
}

export function tokenizeSearchText(value: string): string[] {
  return normalizeSearchText(value).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

export function buildProductSearchIndex(product: ProductSearchFields): {
  searchTokens: string[];
  searchSignatures: string[];
} {
  const searchTokens = [...new Set(
    tokenizeSearchText([product.name, ...(product.tags || [])].join(' '))
      .filter(token => token.length >= 2 && token.length <= 40)
  )].slice(0, 40);
  const signatures = new Set<string>();

  for (const token of searchTokens.slice(0, 15)) {
    if (token.length < 3 || token.length > 12) continue;
    for (const signature of getDeletionSignatures(token)) {
      signatures.add(`${token.length}:${signature}`);
    }
  }

  return { searchTokens, searchSignatures: [...signatures] };
}

function getDeletionSignatures(value: string, maximumDeletions = 2): Set<string> {
  const signatures = new Set<string>([value]);
  if (maximumDeletions >= 1) {
    for (let first = 0; first < value.length; first++) {
      const oneRemoved = value.slice(0, first) + value.slice(first + 1);
      if (oneRemoved.length >= 2) signatures.add(oneRemoved);
      if (maximumDeletions < 2) continue;

      for (let second = first + 1; second < value.length; second++) {
        const twoRemoved = value.slice(0, first) + value.slice(first + 1, second) + value.slice(second + 1);
        if (twoRemoved.length >= 2) signatures.add(twoRemoved);
      }
    }
  }
  return signatures;
}

function editDistanceAtMostTwo(left: string, right: string): number {
  if (Math.abs(left.length - right.length) > 2) return 3;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);

  for (let row = 1; row <= left.length; row++) {
    const current = [row];
    let rowMinimum = row;
    for (let column = 1; column <= right.length; column++) {
      const cost = left[row - 1] === right[column - 1] ? 0 : 1;
      const distance = Math.min(
        previous[column] + 1,
        current[column - 1] + 1,
        previous[column - 1] + cost
      );
      current[column] = distance;
      rowMinimum = Math.min(rowMinimum, distance);
    }
    if (rowMinimum > 2) return 3;
    previous = current;
  }

  return previous[right.length];
}

export function findTypoSuggestion(query: string, candidateTokens: string[]): string | null {
  const queryTokens = tokenizeSearchText(query)
    .filter(token => token.length >= 4 && token.length <= 12)
    .slice(0, 5);
  const searchableTokens = [...new Set(candidateTokens)]
    .filter(token => token.length >= 3 && token.length <= 12)
    .slice(0, 500);
  let bestDistance = 3;
  const matches: { queryToken: string; candidateToken: string }[] = [];

  for (const queryToken of queryTokens) {
    for (const candidateToken of searchableTokens) {
      if (candidateToken === queryToken) continue;
      const distance = editDistanceAtMostTwo(queryToken, candidateToken);
      if (distance < 1 || distance > 2) continue;

      if (distance < bestDistance) {
        bestDistance = distance;
        matches.length = 0;
      }
      if (distance === bestDistance) {
        matches.push({ queryToken, candidateToken });
      }
    }
  }

  const uniqueMatches = [...new Map(
    matches.map(match => [`${match.queryToken}\u0000${match.candidateToken}`, match])
  ).values()];
  const queryTerms = [...new Set(uniqueMatches.map(match => match.queryToken))];
  const replacements = [...new Set(uniqueMatches.map(match => match.candidateToken))];
  if (queryTerms.length !== 1 || replacements.length !== 1) return null;

  const [queryTerm] = queryTerms;
  const [replacement] = replacements;
  return queryTokens.map(token => token === queryTerm ? replacement : token).join(' ');
}

export function getSearchSignatures(query: string): string[] {
  const signatures = new Set<string>();
  for (const token of tokenizeSearchText(query).filter(value => value.length >= 4 && value.length <= 12).slice(0, 5)) {
    for (let candidateLength = Math.max(3, token.length - 2); candidateLength <= Math.min(12, token.length + 2); candidateLength++) {
      const commonLength = Math.max(2, Math.max(token.length, candidateLength) - 2);
      const maximumDeletions = Math.min(2, token.length - commonLength);
      for (const signature of getDeletionSignatures(token, maximumDeletions)) {
        signatures.add(`${candidateLength}:${signature}`);
      }
    }
  }
  return [...signatures];
}

export function getTrackableSearchQuery(value: string): string | null {
  const query = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().replace(/\s+/g, ' ').slice(0, 100);
  if (!query) return null;

  const looksLikeEmail = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(query);
  const digitCount = (query.match(/\d/g) || []).length;
  if (looksLikeEmail || digitCount >= 10) return null;

  return query;
}

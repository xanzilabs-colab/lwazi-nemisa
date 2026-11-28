export interface ApplyRequestTarget {
  url: string;
  recipeId?: string;
}

export function normalizeApplyTarget(
  value: string,
  origin: string,
  recipeId?: string,
): ApplyRequestTarget | null {
  let base: URL;
  let target: URL;
  try {
    base = new URL(origin);
    target = new URL(value, base);
  } catch {
    return null;
  }
  if ((target.protocol !== "http:" && target.protocol !== "https:") || target.username || target.password) {
    return null;
  }
  const isLocalMock = target.origin === base.origin && /^\/mock-funder\/?$/.test(target.pathname);
  if (isLocalMock) target.pathname = "/mock-funder";
  const resolvedRecipe = recipeId ?? (isLocalMock ? "mock" : undefined);
  return {
    url: target.toString(),
    ...(resolvedRecipe ? { recipeId: resolvedRecipe } : {}),
  };
}

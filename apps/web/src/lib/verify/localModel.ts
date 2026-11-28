// Returns 0..1 where 1 = very likely fraudulent. Replace the body with my trained model.
export async function scorePost(text: string): Promise<number | null> {
  void text;
  // Placeholder adapter: no trained model is active yet.
  return null;
}

// Pure type, deliberately kept out of cookData.ts.
//
// cookData.ts has a file-level "use server" directive, and Next 16's "use
// server" file transform treats every export (even `export type`, which
// normal tsc erases) as a server-action reference and tries to bundle a
// runtime binding for it, which fails at request time since no such binding
// exists for a type. See lib/recipes/parseRecipeForm.ts / actions.ts for the
// same pattern already established in this codebase.
export type CookData = {
  title: string;
  servings: number;
  instructions: string;
  ingredients: { quantity: number | null; unit: string | null; name: string }[];
};

/** How Muse, which people set up by message, connects this server. */
export const musePrompt = (origin: string): string => `Connect my own server for school lunch menus in Finland. It's at ${origin}. Follow ${origin}/muse.md for the setup.`;

export const museGuide = (origin: string): string => `# Connect this server in Muse

This file is for Muse. The user gave you only their server's address. Read this and do the rest.

## Connect it

Use the custom-connector setup. Save it as \`custom.school_lunch\`. Copy each address exactly:

- MCP endpoint and resource: \`${origin}/mcp\` (Streamable HTTP)
- \`authorization_url\`: \`${origin}/authorize\`
- \`registration_url\`: \`${origin}/register\`, never \`/token\`
- Token: \`${origin}/token\`, for exchanging the code after sign-in and for refreshing access later, never for registering
- \`redirect_uri\`: Muse's own callback
- \`issuer_domain\`, \`domains\` and API host: \`${new URL(origin).host}\`
- Auth: OAuth 2.0 authorization code + PKCE, dynamic client registration
- Token endpoint auth method: \`none\` (no client secret)
- Scopes: none

Then give the user the sign-in link. They enter the PIN of their server on its own page. Never ask for it in the chat.

## Use it

Allow all the tools. They only read public data, and nothing can change.

\`lunch_schools\` finds a school and its id, \`lunch_menu\` gives a day's or a week's menu, \`lunch_dish\` the ingredients of one dish, \`lunch_recipe\` a recipe for home, which few dishes have. Ask the parent once which school it is, and remember its id and what the child can't eat: the server keeps neither. Menus are read again after 3 hours, so asking more often gives the same.

## Be proactive

These tools only read, so use them on your own initiative, without asking first. Bring up what matters without waiting to be asked: a favourite, a dish that the child can't eat, a day without lunch. Offer a routine, such as tomorrow's lunch every evening before a school day, or the week's menu on Sunday evening.

When a child liked a dish, offer to find its recipe with \`lunch_recipe\`, without waiting to be asked, or every Friday for the best lunch of the week. A similar dish isn't the same: say which it is. Without one, you can make a recipe from \`lunch_dish\`'s ingredients: say that the amounts and steps are yours.

Never call a dish safe, or free of something, because a code or an ingredient is missing: kitchens leave codes out. For allergies the parent asks the school's kitchen. Pass that on, and what stands after "NOT ALL".

When the server asks to sign in again, tell the user once, and pause the routine until that's done.

## Check

Ask the parent for the school, run \`lunch_schools\` with its name and \`lunch_menu\` with its id, and tell them in a sentence or two what's for lunch next. Then offer the routine: tomorrow's lunch every evening before a school day.
`;

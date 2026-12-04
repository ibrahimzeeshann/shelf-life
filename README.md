# Shelf Life
A shared fridge for roommates, built with Next.js App Router, React, TypeScript and Supabase PostgreSQL. Each student signs in, creates or joins a fridge by code, adds groceries and records what they use.

## Run it locally
1. Install Node.js 22.12 or later and open a terminal in this folder. Run `npm ci`.
2. Create a fresh Supabase project for your team. Run the entire file `supabase/001_fridge.sql` once in its SQL editor. It creates tables, access policies, the signup trigger and transactional database functions.
3. Copy `.env.example` to `.env.local`. Fill in your Supabase project URL and **publishable** key. Keep email/password sign-in enabled. If your project requires email confirmation, confirm each test account before signing in.
4. Run `npm run dev` and open http://localhost:3000. Restart the dev server after changing environment variables.

## Team walkthrough
- **Database:** Read the four tables and the household membership policies in the migration. The create function adds the owner and membership together. The use function locks one grocery row while calculating its remaining stock.
- **REST API:** In `app/api/[...path]/route.ts`, find the seven documented method/path combinations. Each validates a Supabase user token and queries the database with that user's permissions.
- **Frontend:** In `app/page.tsx`, Home manages the session. Kitchen handles fridges, add/use forms and inventory tabs. Use Soon includes active items dated today, within three days or already overdue. Refresh retrieves another roommate's latest changes.
- **Styles:** Edit `app/style.css` for layout, color and mobile behavior.

## Check the first demo
1. Use two separate browser profiles. Create two accounts. In the first, create Apartment 204 and add six eggs.
2. Join from the second account using the invite code. Record two eggs used. Refresh the first window and verify four remain.
3. Add spinach dated tomorrow. Open Use Soon. Search for spinach, then use all. Check it disappears from active inventory.
4. Verify that a separate account outside the household cannot access its items.

## Deploy for the showcase
Push the project files to the team's GitHub repository and import it into the team's Vercel account as a Next.js project. Set the same two environment variables in Vercel before building. Set the Supabase Auth Site URL to the deployed app URL for production confirmation links. Run the two-account walkthrough on the deployed URL before recording. Build locally with `npm run build`.
# shelf-life

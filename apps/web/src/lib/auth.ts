import type { NextAuthOptions } from "next-auth";
import GithubProvider from "next-auth/providers/github";
import CredentialsProvider from "next-auth/providers/credentials";

export const authOptions: NextAuthOptions = {
  providers: [
    GithubProvider({
      clientId : process.env.GITHUB_CLIENT_ID as string,
      clientSecret : process.env.GITHUB_CLIENT_SECRET as string,
    }),
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        
        try {
          const apiUrl = process.env.API_URL || 'http://localhost:4000';
          const res = await fetch(`${apiUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: credentials.email,
              password: credentials.password,
            }),
          });
          
          if (res.ok) {
            const json = await res.json();
            const userData = json.data || json.user; // Fallback just in case
            if (userData) {
              return {
                id: userData.id,
                email: userData.email,
                name: userData.username,
              };
            }
          }
          return null;
        } catch (error) {
          console.error("Credentials error:", error);
          return null;
        }
      }
    })
  ],
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
      }
      return session;
    },
    async jwt({ token, user, account, profile }) {
      // Credentials provider — user.id is already the db cuid from authorize()
      if (account?.provider === "credentials" && user) {
        token.sub = user.id;
        return token;
      }
      
      const isGithub = account?.provider === "github";
      const isNumericGithubId = token.sub && /^\d+$/.test(token.sub);

      // On initial GitHub sign in OR if token.sub is currently a numeric GitHub ID (heals existing sessions)
      if (isGithub || isNumericGithubId) {
        try {
          const apiUrl = process.env.API_URL || 'http://localhost:4000';
          const email = user?.email || token.email;
          if (email) {
            const res = await fetch(`${apiUrl}/api/auth/signin`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                email,
                username: user?.name || token.name || (profile as any)?.login,
                avatarUrl: user?.image || token.picture,
                githubId: (profile as any)?.id?.toString() || (isNumericGithubId ? token.sub : undefined),
                githubUsername: (profile as any)?.login,
              }),
            });
            
            if (res.ok) {
              const json = await res.json();
              const userData = json.data || json.user;
              // Set token.sub to the database cuid()
              if (userData?.id) {
                token.sub = userData.id;
              }
            } else {
              console.error('Failed to upsert user on backend', await res.text());
            }
          }
        } catch (error) {
          console.error('Error in jwt callback:', error);
        }
      }
      return token;
    },
  },
  pages: {
    signIn: "/auth",
  },
};

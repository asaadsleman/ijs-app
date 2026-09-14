import { google } from 'googleapis';
import http from 'node:http';

const CLIENT_ID = process.env.GOOGLE_OAUTH_CLIENT_ID;
const CLIENT_SECRET = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
const REDIRECT_URI = 'http://localhost:53682/oauth2callback';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const PORT = 53682;

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('Missing GOOGLE_OAUTH_CLIENT_ID or GOOGLE_OAUTH_CLIENT_SECRET in .env.local.');
  process.exit(1);
}

const oauth2 = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);

const authUrl = oauth2.generateAuthUrl({
  access_type: 'offline',   // required to receive a refresh token
  prompt: 'consent',        // forces a fresh refresh_token even on re-auth
  scope: SCOPE,
});

console.log('\n1. Open this URL in a browser logged in as the BOOTSTRAP GMAIL:\n');
console.log(authUrl);
console.log('\n2. On "Google hasn\'t verified this app": Advanced → Go to <app name> (unsafe).');
console.log('3. Grant Drive access. Browser redirects to localhost — this script catches it.\n');

const server = http.createServer(async (req, res) => {
  if (!req.url?.startsWith('/oauth2callback')) {
    res.writeHead(404).end();
    return;
  }
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');

  if (error) {
    res.writeHead(400, { 'Content-Type': 'text/plain' }).end(`OAuth error: ${error}`);
    console.error('OAuth error:', error);
    server.close();
    process.exit(1);
  }
  if (!code) {
    res.writeHead(400, { 'Content-Type': 'text/plain' }).end('No code in callback.');
    return;
  }

  try {
    const { tokens } = await oauth2.getToken(code);
    res
      .writeHead(200, { 'Content-Type': 'text/html' })
      .end('<h1>Done.</h1><p>Return to the terminal.</p>');

    if (!tokens.refresh_token) {
      console.error(
        '\nNo refresh_token in response. The bootstrap Gmail has already granted access\n' +
          'to this OAuth client. Revoke it at https://myaccount.google.com/permissions\n' +
          'and re-run this script.',
      );
      server.close();
      process.exit(1);
    }

    console.log('\n=== SUCCESS ===\n');
    console.log('Add this line to .env.local:\n');
    console.log(`GOOGLE_OAUTH_REFRESH_TOKEN=${tokens.refresh_token}`);
    console.log('\nScopes granted:', tokens.scope);
    server.close();
    process.exit(0);
  } catch (err) {
    console.error('Token exchange failed:', err);
    res.writeHead(500).end();
    server.close();
    process.exit(1);
  }
});

server.listen(PORT, () => {
  console.log(`Listening on http://localhost:${PORT} for OAuth callback...`);
});
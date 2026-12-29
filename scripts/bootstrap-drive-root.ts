import { google } from 'googleapis';

const {
  GOOGLE_OAUTH_CLIENT_ID,
  GOOGLE_OAUTH_CLIENT_SECRET,
  GOOGLE_OAUTH_REFRESH_TOKEN,
} = process.env;

if (!GOOGLE_OAUTH_CLIENT_ID || !GOOGLE_OAUTH_CLIENT_SECRET || !GOOGLE_OAUTH_REFRESH_TOKEN) {
  console.error('Missing GOOGLE_OAUTH_* vars in .env.local.');
  process.exit(1);
}

async function main() {
  const oauth2 = new google.auth.OAuth2(GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET);
  oauth2.setCredentials({ refresh_token: GOOGLE_OAUTH_REFRESH_TOKEN });

  const drive = google.drive({ version: 'v3', auth: oauth2 });

  const { data } = await drive.files.create({
    requestBody: {
      name: 'ijst',
      mimeType: 'application/vnd.google-apps.folder',
    },
    fields: 'id, name, webViewLink',
  });

  console.log('\n=== SUCCESS ===\n');
  console.log(`Folder: ${data.name}`);
  console.log(`URL:    ${data.webViewLink}`);
  console.log('\nAdd to .env.local:\n');
  console.log(`GOOGLE_ROOT_FOLDER_ID=${data.id}`);
}

main().catch((err) => {
  console.error('Failed:', err);
  process.exit(1);
});
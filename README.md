# Atlas Drive — MongoDB Atlas + GridFS Cloud Storage

A polished personal cloud-drive dashboard with uploads, downloads, folders, search, storage usage and shareable links for files/folders. Files are stored in MongoDB Atlas using GridFS. No S3/R2/Cloudinary is used.

## Features
- Dashboard UI: grid/list views, search, storage meter, file/folder counts.
- Upload multiple files by picker or drag and drop.
- Create folders and upload files into the current folder.
- Download and delete files.
- Share a file using a unique public link.
- Share a folder using a unique link; recipients can download its files.
- API key protects owner/admin endpoints.
- Public share links are unguessable bearer links. Anyone who has one can access that shared resource.
- GridFS streaming for downloads.

## Requirements
- Node.js 20+
- MongoDB Atlas M0 free cluster
- Postman (optional)

## 1. MongoDB Atlas setup
1. Create a free cluster at https://www.mongodb.com/cloud/atlas/register.
2. Create a database user in **Database Access**.
3. In **Network Access**, add your current IP. For temporary local testing, `0.0.0.0/0` allows connections from anywhere; it is less secure. Prefer your current IP and restrict it again after testing.
4. Choose **Connect → Drivers → Node.js** and copy the URI.
5. URL-encode special characters in the database password if needed.

M0 has 512 MB of storage. GridFS file contents, metadata and indexes all count toward that storage. It is suitable for a small personal prototype, not unlimited storage.

## 2. Configure environment
From the project root:

```bash
cd server
cp .env.example .env
```

On Windows PowerShell, use:
```powershell
Copy-Item .env.example .env
```

Edit `server/.env`:
```env
PORT=5000
MONGODB_URI=mongodb+srv://USERNAME:PASSWORD@YOUR_CLUSTER.mongodb.net/?retryWrites=true&w=majority
DB_NAME=atlas_cloud_drive
API_KEY=put_a_long_random_secret_here_at_least_32_characters
MAX_FILE_SIZE_MB=20
CLIENT_ORIGIN=http://localhost:5173
PUBLIC_APP_URL=http://localhost:5173
```

Generate a strong API key:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Put the result in `API_KEY`. Do not commit `.env`.

## 3. Configure frontend
In another terminal, from project root:
```bash
cd client
```
Copy `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`). For local development it should contain:
```env
VITE_API_URL=http://localhost:5000
```

## 4. Install and run
From project root:
```bash
npm install
npm --prefix server install
npm --prefix client install
npm run dev
```
Open http://localhost:5173. Paste the API key from `server/.env` into the connection screen.

Alternative: run server and client in separate terminals:
```bash
cd server
npm install
npm run dev
```
```bash
cd client
npm install
npm run dev
```

## 5. How sharing works
- Click the share icon beside a file or folder.
- The API generates a random 192-bit token and returns a link such as `http://localhost:5173/share/TOKEN`.
- A file link opens a clean public share page with a download/open action.
- A folder link shows the files directly inside that folder and lets recipients download them.
- The share URL is a bearer credential: anyone who has it can access the resource. Do not share sensitive files publicly.
- Deleting a file/folder removes its associated share records. A folder must be empty before it can be deleted.
- Folder links include files directly inside that folder, not nested subfolders.
- Share links are not currently password-protected or time-limited.

## 6. Deploying so links work from anywhere
The frontend and backend must both be deployed. MongoDB Atlas stores files but does not host the API or dashboard.
1. Deploy the `server` folder to a Node-compatible host.
2. Set the server environment variables in the host dashboard. Set `CLIENT_ORIGIN` to the deployed frontend URL and `PUBLIC_APP_URL` to that same frontend URL.
3. Deploy the `client` folder as a Vite static site. Set `VITE_API_URL` to the deployed server URL.
4. Configure SPA fallback so `/share/:token` serves `index.html`.
5. Use HTTPS. Restrict Atlas Network Access to the backend host's outbound IP if possible.
6. For the share links to work for recipients, `PUBLIC_APP_URL` must be the public frontend domain, not localhost.

## 7. API endpoints
All owner routes require `x-api-key`.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/overview` | Storage usage and counts |
| GET | `/api/folders?parentId=` | List folders |
| POST | `/api/folders` | Create folder `{name,parentId?}` |
| PATCH | `/api/folders/:id` | Rename folder `{name}` |
| DELETE | `/api/folders/:id` | Delete empty folder |
| GET | `/api/files?folderId=` | List files |
| POST | `/api/files/upload` | Upload multipart field `file`, optional `folderId` |
| PATCH | `/api/files/:id` | Rename/move file |
| DELETE | `/api/files/:id` | Delete file |
| POST | `/api/shares` | Create share `{resourceType:"file"|"folder",resourceId}` |
| GET | `/api/public/:token` | Public share metadata |
| GET | `/api/public/:token/download` | Download shared file |
| GET | `/api/public/:token/files/:fileId/download` | Download file in shared folder |

## Security notes
This is a personal single-owner starter, not a finished multi-user SaaS product. The API key is stored in browser localStorage for convenience and can be read by anyone with access to that browser profile. Do not deploy this dashboard as a public multi-user service with one shared admin key. For production multi-user access, add user accounts, per-user authorization, ownership fields on files/folders, upload quotas, audit logs and malware scanning.

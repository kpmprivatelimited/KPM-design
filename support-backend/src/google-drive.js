export async function getDriveToken(env) {
  if (!env.GOOGLE_CLIENT_ID ||
      !env.GOOGLE_CLIENT_SECRET ||
      !env.GOOGLE_REFRESH_TOKEN) {
    throw new Error("Google Drive is not configured");
  }

  const response = await fetch(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        refresh_token: env.GOOGLE_REFRESH_TOKEN,
        grant_type: "refresh_token"
      })
    }
  );

  if (!response.ok) {
    let providerError = "unknown_error";
    try {
      const failure = await response.json();
      providerError = String(failure?.error || "unknown_error").replace(/[^a-z0-9_-]/gi, "").slice(0, 64);
    } catch {}
    console.error("KPM Google Drive token refresh rejected", { status: response.status, error: providerError });
    throw new Error("Google Drive authorization failed (" + providerError + ")");
  }

  const data = await response.json();
  if (!data.access_token) {
    throw new Error("Google Drive token unavailable");
  }
  return data.access_token;
}

export async function createDriveFolder(env) {
  const token = await getDriveToken(env);

  const response = await fetch(
    "https://www.googleapis.com/drive/v3/files?fields=id,name",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        name: "KPM Chat Attachments",
        mimeType: "application/vnd.google-apps.folder"
      })
    }
  );

  if (!response.ok) {
    throw new Error("Unable to create Drive folder");
  }

  return response.json();
}

export const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024;

export async function uploadDriveFile(env, file) {
  if (!file.size || file.size > MAX_ATTACHMENT_SIZE) {
    throw new Error("File must be between 1 byte and 10 MB");
  }

  if (!env.GOOGLE_DRIVE_FOLDER_ID) {
    throw new Error("Google Drive folder is not configured");
  }

  const token = await getDriveToken(env);
  const boundary = "kpm_" + crypto.randomUUID();
  const metadata = {
    name: file.name,
    parents: [env.GOOGLE_DRIVE_FOLDER_ID]
  };

  const body = new Blob([
    "--" + boundary + "\r\n",
    "Content-Type: application/json; charset=UTF-8\r\n\r\n",
    JSON.stringify(metadata),
    "\r\n--" + boundary + "\r\n",
    "Content-Type: application/octet-stream\r\n\r\n",
    file,
    "\r\n--" + boundary + "--\r\n"
  ]);

  const response = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "multipart/related; boundary=" + boundary
      },
      body
    }
  );

  if (!response.ok) {
    throw new Error("Google Drive upload failed");
  }

  return response.json();
}

export async function downloadDriveFile(env, fileId) {
  const token = await getDriveToken(env);

  const response = await fetch(
    "https://www.googleapis.com/drive/v3/files/" +
    encodeURIComponent(fileId) + "?alt=media",
    {
      headers: {
        Authorization: "Bearer " + token
      }
    }
  );

  if (!response.ok) {
    throw new Error("Google Drive download failed");
  }

  return response;
}

export async function deleteDriveFile(env, fileId) {
  const token = await getDriveToken(env);

  const response = await fetch(
    "https://www.googleapis.com/drive/v3/files/" +
    encodeURIComponent(fileId),
    {
      method: "DELETE",
      headers: {
        Authorization: "Bearer " + token
      }
    }
  );

  if (!response.ok && response.status !== 404) {
    throw new Error("Google Drive cleanup failed");
  }
}

// Only the Worker can read the OAuth secret. Store a coarse outcome privately,
// never a token, folder identifier, attachment name or Google response.
export async function checkDriveAccess(env) {
  const db = env.DB;
  const row = await db.prepare(`INSERT INTO support_provider_health(provider,checked_at,status)
    VALUES('drive',unixepoch(),'checking') ON CONFLICT(provider) DO UPDATE SET
    checked_at=excluded.checked_at,status='checking'
    WHERE checked_at < unixepoch()-3600 RETURNING checked_at`).first();
  if (!row) return;
  let status = "configuration_missing";
  if (env.GOOGLE_DRIVE_FOLDER_ID && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN) {
    try {
      status = "authorization_failed";
      const token = await getDriveToken(env);
      status = "folder_unavailable";
      const response = await fetch("https://www.googleapis.com/drive/v3/files/" +
        encodeURIComponent(env.GOOGLE_DRIVE_FOLDER_ID) +
        "?supportsAllDrives=true&fields=mimeType,trashed,capabilities(canAddChildren)", {
        headers: {Authorization: "Bearer " + token}, signal: AbortSignal.timeout(8000)
      });
      if (response.ok) {
        const folder = await response.json();
        status = !folder.trashed && folder.mimeType === "application/vnd.google-apps.folder"
          && folder.capabilities?.canAddChildren === true ? "ready" : "folder_not_writable";
      }
    } catch (e) {
      if (e.message?.includes("(invalid_grant)")) status = "reauthorize";
    }
  }
  await db.prepare("UPDATE support_provider_health SET status=? WHERE provider='drive' AND checked_at=?")
    .bind(status,row.checked_at).run();
}

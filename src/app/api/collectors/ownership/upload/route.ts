import { createRuntimeWriteRepositories } from "@/features/data-platform/runtime";
import { syncOwnershipUpload } from "@/features/ownership/sync-ownership-upload";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let formData: FormData;

  try {
    formData = await request.formData();
  } catch {
    return Response.json(
      {
        message: "Invalid multipart form data.",
      },
      { status: 400 },
    );
  }

  const uploadedFile = formData.get("file");
  if (!(uploadedFile instanceof File)) {
    return Response.json(
      {
        message: "PDF file wajib dikirim di field `file`.",
      },
      { status: 400 },
    );
  }

  if (uploadedFile.size === 0) {
    return Response.json(
      {
        message: "Uploaded ownership PDF is empty.",
      },
      { status: 400 },
    );
  }

  const repositories = createRuntimeWriteRepositories();
  const arrayBuffer = await uploadedFile.arrayBuffer();
  const result = await syncOwnershipUpload({
    fileName: uploadedFile.name,
    buffer: Buffer.from(arrayBuffer),
    repositories,
  });

  if (!result.ok) {
    return Response.json(
      {
        message: result.error,
      },
      { status: 400 },
    );
  }

  return Response.json(result);
}

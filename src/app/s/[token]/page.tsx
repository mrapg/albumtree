import { ShareGalleryClient } from "@/components/ShareGalleryClient";

export default async function SharedAlbumPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <ShareGalleryClient token={token} />;
}

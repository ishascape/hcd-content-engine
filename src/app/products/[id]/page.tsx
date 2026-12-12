import { notFound } from "next/navigation";
import { ProductEditor } from "@/components/products/product-editor";
import { can, currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = await db();
  const product = await store.get("products", id);
  if (!product) notFound();
  const assets = await store.list("assets", { where: { productId: id } });
  const user = await currentUser();
  const images = assets.filter((a) => ["product_photo", "packaging_photo", "cutout"].includes(a.kind)).map((a) => ({ id: a.id, kind: a.kind, placeholder: a.isPlaceholder, name: a.originalName, derived: !!a.derivedFromAssetId }));
  return <ProductEditor product={product} images={images} canConfirm={!!user && can(user, "library.confirm")} />;
}

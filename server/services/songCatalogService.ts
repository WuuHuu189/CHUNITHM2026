import { config } from "../config";
import { upstreamError } from "../errors";
import type { RawSongCatalog } from "../types";
import type { SongCatalog } from "../../shared/report";
import type { LxnsClient } from "./lxnsClient";
import { normalizeCatalog } from "./normalizer";

export async function getSongCatalog(
  client: LxnsClient,
  options: { refresh?: boolean } = {},
): Promise<SongCatalog> {
  const raw = await client.request<RawSongCatalog>("chunithm/song/list", {
    cacheTtlSeconds: config.cacheTtl.songs,
    bypassCache: options.refresh ?? false,
    allowStale: true,
  });
  const catalog = normalizeCatalog(raw);
  if (catalog.songs.length === 0) {
    throw upstreamError("LXNS 公共曲目列表为空或结构发生变化。");
  }
  return catalog;
}

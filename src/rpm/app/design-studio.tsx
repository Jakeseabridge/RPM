"use client";

import { useEffect, useState } from "react";

type ProjectChoice = {
  id: string;
  jobNumber: string;
  name: string;
  address: string;
};

type DesignConcept = {
  id: string;
  projectId: string;
  title: string;
  prompt: string;
  roomType: string;
  style: string;
  quality: string;
  sourceFileName: string;
  referenceCount: number;
  createdBy: string;
  createdAt: string;
  sourceUrl: string;
  resultUrl: string;
};

const ROOM_TYPES = [
  "Kitchen",
  "Bathroom",
  "Living room",
  "Bedroom",
  "Dining room",
  "Laundry room",
  "Home office",
  "Basement",
  "Exterior",
  "Other",
];

const STYLES = [
  "Contemporary",
  "Modern farmhouse",
  "Traditional",
  "Transitional",
  "Coastal",
  "Craftsman",
  "Minimal",
  "Luxury",
];

function projectLabel(project: ProjectChoice) {
  return `${project.jobNumber ? `${project.jobNumber} · ` : ""}${project.name}`;
}

function dateLabel(value: string) {
  const date = new Date(value.replace(" ", "T") + (value.includes("Z") ? "" : "Z"));
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
}

function imageBlob(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("Unable to optimize this photo")),
      "image/jpeg",
      quality,
    );
  });
}

async function optimizeImage(
  file: File,
  maxDimension: number,
  targetBytes: number,
) {
  if (file.size <= targetBytes) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(
      `${file.name} could not be prepared. Save it as a JPG or PNG and try again.`,
    );
  }
  let scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  let quality = 0.88;
  let best: Blob | undefined;
  try {
    for (let attempt = 0; attempt < 9; attempt += 1) {
      const width = Math.max(640, Math.round(bitmap.width * scale));
      const height = Math.max(480, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Your browser could not prepare this photo");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);
      best = await imageBlob(canvas, quality);
      if (best.size <= targetBytes) break;
      if (quality > 0.58) quality -= 0.1;
      else {
        scale *= 0.8;
        quality = 0.78;
      }
    }
  } finally {
    bitmap.close();
  }
  if (!best || best.size > targetBytes)
    throw new Error(`${file.name} is still too large after photo optimization`);
  const baseName = file.name.replace(/\.[^.]+$/, "") || "room-photo";
  return new File([best], `${baseName}-optimized.jpg`, {
    type: "image/jpeg",
    lastModified: Date.now(),
  });
}

async function apiPayload<T>(response: Response) {
  const body = await response.text();
  try {
    return JSON.parse(body) as T;
  } catch {
    if (response.status === 413 || /payload too large/i.test(body))
      throw new Error(
        "The selected photos were too large to upload. Design Studio now optimizes them automatically; reselect the photos and try again.",
      );
    throw new Error(
      response.ok
        ? "Design Studio received an unreadable response"
        : `Design Studio could not complete the request (${response.status})`,
    );
  }
}

async function stageDesignImage(file: File) {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/design-studio-uploads", {
    method: "POST",
    body: form,
  });
  const data = await apiPayload<{
    error?: string;
    upload?: { id: string; fileName: string; size: number };
  }>(response);
  if (!response.ok || !data.upload)
    throw new Error(data.error || "Unable to prepare this design photo");
  return data.upload;
}

export default function DesignStudio({
  projects,
  flash,
}: {
  projects: ProjectChoice[];
  flash: (message: string) => void;
}) {
  const [concepts, setConcepts] = useState<DesignConcept[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [roomType, setRoomType] = useState("Kitchen");
  const [style, setStyle] = useState("Transitional");
  const [quality, setQuality] = useState("medium");
  const [prompt, setPrompt] = useState("");
  const [source, setSource] = useState<File>();
  const [referenceFiles, setReferenceFiles] = useState<File[]>([]);
  const [sourcePreview, setSourcePreview] = useState("");
  const [referencePreviews, setReferencePreviews] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [generationStage, setGenerationStage] = useState("Preparing photos");
  const [error, setError] = useState("");

  const selected = concepts.find((concept) => concept.id === selectedId);
  const linkedProject = projects.find(
    (project) => project.id === selected?.projectId,
  );

  const load = async (selectNewest = false) => {
    setLoading(true);
    try {
      const response = await fetch("/api/design-studio");
      const data = (await response.json()) as {
        error?: string;
        concepts?: DesignConcept[];
      };
      if (!response.ok)
        throw new Error(data.error || "Unable to load Design Studio");
      const next = data.concepts || [];
      setConcepts(next);
      setSelectedId((current) =>
        selectNewest || !next.some((concept) => concept.id === current)
          ? next[0]?.id || ""
          : current,
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to load Design Studio",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let current = true;
    fetch("/api/design-studio")
      .then(async (response) => {
        const data = (await response.json()) as {
          error?: string;
          concepts?: DesignConcept[];
        };
        if (!response.ok)
          throw new Error(data.error || "Unable to load Design Studio");
        if (!current) return;
        const next = data.concepts || [];
        setConcepts(next);
        setSelectedId(next[0]?.id || "");
      })
      .catch((reason) => {
        if (current)
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load Design Studio",
          );
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, []);

  const addReferences = (files: FileList | null) => {
    if (!files) return;
    const accepted = Array.from(files).slice(0, 8 - referenceFiles.length);
    setReferenceFiles((current) => [...current, ...accepted]);
    setReferencePreviews((current) => [
      ...current,
      ...accepted.map((file) => URL.createObjectURL(file)),
    ]);
    if (referenceFiles.length + files.length > 8)
      flash("Design Studio accepts up to eight finish references");
  };

  const generate = async () => {
    if (!source) {
      setError("Upload the existing room photo first");
      return;
    }
    if (prompt.trim().length < 10) {
      setError("Describe the restored room and the finishes you want");
      return;
    }
    setGenerating(true);
    setGenerationStage("Optimizing photos for upload");
    setError("");
    try {
      const optimizedSource = await optimizeImage(
        source,
        1800,
        850 * 1024,
      );
      const optimizedReferences: File[] = [];
      for (const file of referenceFiles)
        optimizedReferences.push(
          await optimizeImage(file, 1200, 350 * 1024),
        );
      setGenerationStage("Uploading room photo");
      const sourceUpload = await stageDesignImage(optimizedSource);
      const referenceUploadIds: string[] = [];
      for (let index = 0; index < optimizedReferences.length; index += 1) {
        setGenerationStage(
          `Uploading finish reference ${index + 1} of ${optimizedReferences.length}`,
        );
        const upload = await stageDesignImage(optimizedReferences[index]);
        referenceUploadIds.push(upload.id);
      }
      setGenerationStage("Rendering room concept");
      const response = await fetch("/api/design-studio", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          projectId,
          title,
          roomType,
          style,
          quality,
          prompt: prompt.trim(),
          sourceUploadId: sourceUpload.id,
          referenceUploadIds,
        }),
      });
      const data = await apiPayload<{
        error?: string;
        concept?: DesignConcept;
      }>(response);
      if (!response.ok)
        throw new Error(data.error || "Unable to generate the room concept");
      await load(true);
      flash("Room concept generated and saved");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to generate the room concept",
      );
    } finally {
      setGenerating(false);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm("Delete this room concept and its stored images?")) return;
    setError("");
    try {
      const response = await fetch("/api/design-studio", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to delete concept");
      await load();
      flash("Design concept deleted");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to delete concept");
    }
  };

  const resetDraft = () => {
    setTitle("");
    setPrompt("");
    setSource(undefined);
    if (sourcePreview) URL.revokeObjectURL(sourcePreview);
    referencePreviews.forEach((url) => URL.revokeObjectURL(url));
    setSourcePreview("");
    setReferenceFiles([]);
    setReferencePreviews([]);
    setError("");
  };

  return (
    <div className="design-studio-page">
      <header className="design-studio-hero">
        <div>
          <span className="eyebrow">AI CUSTOMER VISUALIZATION</span>
          <h1>Design Studio</h1>
          <p>
            Turn a damaged-room photo into a photorealistic restoration concept.
            Keep the room&apos;s structure, then apply customer-selected finishes,
            colors, flooring, cabinetry, and style references.
          </p>
        </div>
        <div className="design-studio-badge">
          <b>GPT IMAGE</b>
          <span>High-fidelity room editing</span>
        </div>
      </header>

      <div className="design-studio-layout">
        <section className="design-builder panel">
          <div className="design-section-heading">
            <span>01</span>
            <div>
              <h2>Build a room concept</h2>
              <p>The existing room is always treated as the structural source.</p>
            </div>
          </div>

          <div className="design-form-grid">
            <label>
              <span>LINK TO PROJECT · OPTIONAL</span>
              <select
                className="text-input"
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
              >
                <option value="">Company concept · no project</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {projectLabel(project)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>CONCEPT NAME · OPTIONAL</span>
              <input
                className="text-input"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={`${roomType} restoration concept`}
              />
            </label>
            <label>
              <span>ROOM</span>
              <select
                className="text-input"
                value={roomType}
                onChange={(event) => setRoomType(event.target.value)}
              >
                {ROOM_TYPES.map((room) => (
                  <option key={room}>{room}</option>
                ))}
              </select>
            </label>
            <label>
              <span>DESIGN DIRECTION</span>
              <select
                className="text-input"
                value={style}
                onChange={(event) => setStyle(event.target.value)}
              >
                {STYLES.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="design-upload-grid">
            <label className={sourcePreview ? "design-drop has-image" : "design-drop"}>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  if (sourcePreview) URL.revokeObjectURL(sourcePreview);
                  setSource(file);
                  setSourcePreview(URL.createObjectURL(file));
                }}
              />
              {sourcePreview ? (
                <img src={sourcePreview} alt="Existing room preview" />
              ) : (
                <div>
                  <b>＋</b>
                  <strong>Upload existing room</strong>
                  <span>
                    Required · JPG, PNG, or WebP · large photos optimized
                    automatically
                  </span>
                </div>
              )}
              {sourcePreview && <em>Change room photo</em>}
            </label>

            <div className="reference-upload">
              <div>
                <strong>Finish references</strong>
                <span>
                  Flooring, cabinets, tile, paint, counters, fixtures, or an
                  inspiration room
                </span>
              </div>
              <div className="reference-preview-grid">
                {referencePreviews.map((url, index) => (
                  <figure key={url}>
                    <img src={url} alt={`Finish reference ${index + 1}`} />
                    <button
                      type="button"
                      aria-label={`Remove ${referenceFiles[index]?.name}`}
                      onClick={() => {
                        URL.revokeObjectURL(referencePreviews[index]);
                        setReferenceFiles((current) =>
                          current.filter((_, itemIndex) => itemIndex !== index),
                        );
                        setReferencePreviews((current) =>
                          current.filter((_, itemIndex) => itemIndex !== index),
                        );
                      }}
                    >
                      ×
                    </button>
                  </figure>
                ))}
                {referenceFiles.length < 8 && (
                  <label className="reference-add">
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) => {
                        addReferences(event.target.files);
                        event.currentTarget.value = "";
                      }}
                    />
                    <b>＋</b>
                    <span>Add references</span>
                  </label>
                )}
              </div>
              <small>
                {referenceFiles.length}/8 reference photos selected · optimized
                automatically before upload
              </small>
            </div>
          </div>

          <label className="design-prompt-label">
            <span>DESCRIBE THE RESTORED ROOM</span>
            <textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="Example: Restore this fire-damaged kitchen with white shaker cabinets, light oak LVP flooring, soft grey walls, quartz counters, brushed nickel hardware, and warm under-cabinet lighting. Keep the existing window and door locations."
            />
            <small>{prompt.length}/4,000 characters</small>
          </label>

          <div className="design-generate-row">
            <label>
              <span>RENDER QUALITY</span>
              <select
                className="text-input"
                value={quality}
                onChange={(event) => setQuality(event.target.value)}
              >
                <option value="low">Draft · fastest</option>
                <option value="medium">Presentation · recommended</option>
                <option value="high">High detail · slower</option>
              </select>
            </label>
            <button className="secondary" type="button" onClick={resetDraft}>
              Clear
            </button>
            <button
              className="primary design-generate"
              type="button"
              disabled={generating || !source || prompt.trim().length < 10}
              onClick={() => void generate()}
            >
              {generating
                ? `${generationStage}…`
                : "Generate restoration concept →"}
            </button>
          </div>
          {generating && (
            <div className="design-progress">
              <i />
              <div>
                <strong>{generationStage}</strong>
                <span>
                  High-fidelity room edits can take a few minutes. Keep this page
                  open while the image is rendered and saved.
                </span>
              </div>
            </div>
          )}
          {error && <p className="form-error design-error">{error}</p>}
          <p className="design-disclaimer">
            Design Studio creates conceptual visualizations. Confirm dimensions,
            availability, code requirements, and final selections before ordering
            or construction.
          </p>
        </section>

        <aside className="design-output panel">
          <div className="design-section-heading compact">
            <span>02</span>
            <div>
              <h2>Customer presentation</h2>
              <p>Compare the existing room with the generated restoration.</p>
            </div>
          </div>
          {selected ? (
            <>
              <div className="design-output-meta">
                <div>
                  <span>{selected.roomType} · {selected.style || "Custom"}</span>
                  <h3>{selected.title}</h3>
                  <p>
                    {linkedProject
                      ? `${projectLabel(linkedProject)} · ${linkedProject.address || "No address"}`
                      : "Company concept"}
                  </p>
                </div>
                <span>{dateLabel(selected.createdAt)}</span>
              </div>
              <div className="before-after-grid">
                <figure>
                  <img src={selected.sourceUrl} alt="Existing room" />
                  <figcaption>BEFORE · EXISTING ROOM</figcaption>
                </figure>
                <figure>
                  <img src={selected.resultUrl} alt="AI-generated restoration concept" />
                  <figcaption>CONCEPT · RESTORED ROOM</figcaption>
                </figure>
              </div>
              <blockquote>{selected.prompt}</blockquote>
              <div className="design-output-actions">
                <a
                  className="primary"
                  href={`${selected.resultUrl}&download=1`}
                >
                  Download concept
                </a>
                <a
                  className="secondary"
                  href={selected.resultUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open full size
                </a>
                <button
                  className="danger"
                  type="button"
                  onClick={() => void remove(selected.id)}
                >
                  Delete
                </button>
              </div>
            </>
          ) : (
            <div className="design-empty">
              <b>◇</b>
              <h3>Your generated room will appear here</h3>
              <p>
                Upload an existing-room photo, describe the restoration, and add
                any customer-selected finish references.
              </p>
            </div>
          )}
        </aside>
      </div>

      <section className="design-history panel">
        <div className="design-section-heading compact">
          <span>03</span>
          <div>
            <h2>Saved concepts</h2>
            <p>Reusable customer presentations from your authorized projects.</p>
          </div>
        </div>
        {loading ? (
          <div className="design-history-loading">Loading saved concepts…</div>
        ) : concepts.length ? (
          <div className="design-history-grid">
            {concepts.map((concept) => {
              const project = projects.find((item) => item.id === concept.projectId);
              return (
                <button
                  key={concept.id}
                  className={concept.id === selectedId ? "active" : ""}
                  onClick={() => setSelectedId(concept.id)}
                >
                  <img src={concept.resultUrl} alt="Saved room concept" />
                  <span>
                    <strong>{concept.title}</strong>
                    <small>
                      {project ? projectLabel(project) : "Company concept"} ·{" "}
                      {concept.referenceCount} reference
                      {concept.referenceCount === 1 ? "" : "s"}
                    </small>
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="design-history-loading">No room concepts saved yet.</div>
        )}
      </section>
    </div>
  );
}

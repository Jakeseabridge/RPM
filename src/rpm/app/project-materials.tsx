"use client";

import { useState } from "react";
import {
  buildMaterialTakeoff,
  materialQuantityLabel,
  type MaterialTask,
} from "../lib/materials";

export default function ProjectMaterials({
  projectId,
  projectName,
  tasks,
}: {
  projectId: string;
  projectName: string;
  tasks: MaterialTask[];
}) {
  const materials = buildMaterialTakeoff(tasks),
    trades = new Set(materials.map((item) => item.trade)).size,
    [sharing, setSharing] = useState(false),
    [error, setError] = useState("");
  const reportUrl = `/api/materials-report?projectId=${encodeURIComponent(projectId)}`;
  const emailList = async () => {
    setSharing(true);
    setError("");
    try {
      const response = await fetch(reportUrl);
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Unable to prepare the materials PDF");
      }
      const blob = await response.blob(),
        slug =
          projectName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "") || "project",
        file = new File([blob], `${slug}-materials-list.pdf`, {
          type: "application/pdf",
        }),
        subject = `${projectName} | Materials List`,
        message = `Attached is the current major material purchasing list for ${projectName}.\n\nThe list is generated from the approved estimate and change orders in Rhino Project Management (RPM).`;
      const shareData = { title: subject, text: message, files: [file] };
      if (navigator.share && navigator.canShare?.(shareData))
        await navigator.share(shareData);
      else {
        const anchor = document.createElement("a");
        anchor.href = URL.createObjectURL(blob);
        anchor.download = file.name;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
        window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`${message}\n\nThe PDF has been downloaded—attach ${file.name} to this email.`)}`;
      }
    } catch (reason) {
      if (reason instanceof Error && reason.name !== "AbortError")
        setError(reason.message || "Unable to prepare email");
    } finally {
      setSharing(false);
    }
  };
  const homeDepotSearch = (material: string) =>
    `https://www.homedepot.com/s/${encodeURIComponent(material.replace(/\s+/g, " ").trim())}`;
  return (
    <div className="materials-takeoff">
      <div className="workspace-heading">
        <div>
          <h3>Major material takeoff</h3>
          <p>
            Store-purchase materials calculated from replacement scope only.
            Detach/reset and removal-only lines are excluded.
          </p>
        </div>
        <div className="materials-actions">
          <a className="secondary" href={reportUrl}>
            Export PDF ↓
          </a>
          <button className="primary" onClick={emailList} disabled={sharing}>
            {sharing ? "Preparing…" : "Email materials list"}
          </button>
        </div>
      </div>
      {error && <p className="form-error">{error}</p>}
      <div className="materials-summary">
        <div>
          <small>MAJOR MATERIALS</small>
          <strong>{materials.length}</strong>
          <span>Purchasable items only</span>
        </div>
        <div>
          <small>TRADES COVERED</small>
          <strong>{trades}</strong>
          <span>From replacement scope</span>
        </div>
        <div>
          <small>WASTE FACTOR</small>
          <strong>10%</strong>
          <span>Cut and coverage goods</span>
        </div>
        <div>
          <small>ROUNDING</small>
          <strong>Always up</strong>
          <span>Whole sheets, sticks, and packages</span>
        </div>
      </div>
      {materials.length ? (
        <div className="materials-table">
          <div className="materials-row head">
            <span>TRADE / MATERIAL</span>
            <span>ESTIMATE QTY.</span>
            <span>WITH WASTE</span>
            <span>BUY</span>
            <span>CALCULATION / STORE</span>
          </div>
          {materials.map((item) => (
            <div className="materials-row" key={item.key}>
              <span>
                <strong>{item.material}</strong>
                <small>
                  {item.trade} · {item.sourceItems} scope item
                  {item.sourceItems === 1 ? "" : "s"}
                </small>
              </span>
              <span>
                {materialQuantityLabel(
                  item.estimateQuantity,
                  item.estimateUnit,
                )}
              </span>
              <span>
                {materialQuantityLabel(
                  item.adjustedQuantity,
                  item.adjustedUnit,
                )}
              </span>
              <span>
                <strong>
                  {materialQuantityLabel(
                    item.purchaseQuantity,
                    item.purchaseUnit,
                  )}
                </strong>
              </span>
              <span>
                <small>{item.assumption}</small>
                <a
                  className="home-depot-search"
                  href={homeDepotSearch(item.material)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Find at Home Depot ↗
                </a>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="workspace-empty">
          <strong>No replacement materials found</strong>
          <p>
            Import an estimate with searchable replacement quantities.
            Detach/reset, removal-only work, labor-only lines, and minor
            consumables are excluded.
          </p>
        </div>
      )}
      <div className="materials-note">
        <strong>Planning takeoff</strong>
        <p>
          Quantities are estimating aids based on replacement scope, a 10% waste
          factor, and common package coverage. Confirm profile, product
          selection, local code, coats, manufacturer coverage, store inventory,
          and fulfillment before ordering.
        </p>
      </div>
    </div>
  );
}

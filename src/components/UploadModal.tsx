"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Loader2, UploadCloud, X } from "lucide-react";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { FileDropzoneList } from "@/components/upload/FileDropzoneList";
import { UploadFormFields } from "@/components/upload/UploadFormFields";
import { prepareAndUploadResource } from "@/components/upload/uploadApi";
import { isPdfFile, isSupportedImageFile } from "@/lib/pdf-converter";
import type {
  Module,
  PublicResource,
  ResourceCategory,
  Semester,
} from "@/lib/types";

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  semesters: Semester[];
  modules: Module[];
  initialSemesterId?: string;
  initialModuleId?: string;
  initialCategory?: ResourceCategory;
  onUploaded: (resource: PublicResource) => void;
}

export function UploadModal({
  isOpen,
  onClose,
  semesters,
  modules,
  initialSemesterId,
  initialModuleId,
  initialCategory,
  onUploaded,
}: UploadModalProps) {
  const [selectedSemesterId, setSelectedSemesterId] = useState<string>("");
  const [selectedModuleId, setSelectedModuleId] = useState<string>("");
  const [category, setCategory] = useState<ResourceCategory>("Cours");
  const [title, setTitle] = useState("");
  const [uploaderName, setUploaderName] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [honeypot, setHoneypot] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);

  const [progressStage, setProgressStage] = useState<string>("");
  const [progressPct, setProgressPct] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const formOpenedAtRef = useRef<number>(0);

  const activeSemesters = useMemo(
    () => semesters.filter((s) => s.is_active),
    [semesters]
  );

  const filteredModules = useMemo(
    () =>
      modules
        .filter((m) => m.semester_id === selectedSemesterId)
        .sort((a, b) => a.display_order - b.display_order),
    [modules, selectedSemesterId]
  );

  useEffect(() => {
    if (!isOpen) return;

    formOpenedAtRef.current = Date.now();
    setErrorMsg(null);
    setSuccessMsg(null);
    setProgressStage("");
    setProgressPct(0);

    const semId =
      initialSemesterId || activeSemesters[0]?.id || semesters[0]?.id || "";
    setSelectedSemesterId(semId);

    const modsForSem = modules
      .filter((m) => m.semester_id === semId)
      .sort((a, b) => a.display_order - b.display_order);

    setSelectedModuleId(initialModuleId || modsForSem[0]?.id || "");
    setCategory(initialCategory || "Cours");
  }, [
    isOpen,
    initialSemesterId,
    initialModuleId,
    initialCategory,
    activeSemesters,
    semesters,
    modules,
  ]);

  useEffect(() => {
    if (!selectedSemesterId) return;
    const stillValid = filteredModules.some((m) => m.id === selectedModuleId);
    if (!stillValid) {
      setSelectedModuleId(filteredModules[0]?.id || "");
    }
  }, [selectedSemesterId, filteredModules, selectedModuleId]);

  function handleFileSelection(selectedList: FileList | null) {
    if (!selectedList || selectedList.length === 0) return;
    setErrorMsg(null);
    const incoming = Array.from(selectedList);

    if (incoming.some((f) => isPdfFile(f))) {
      if (incoming.length > 1) {
        setErrorMsg(
          "Sélectionnez soit un seul PDF, soit plusieurs photos à fusionner en PDF."
        );
        return;
      }
      setFiles([incoming[0]]);
      return;
    }

    const unsupported = incoming.find((f) => !isSupportedImageFile(f));
    if (unsupported) {
      setErrorMsg(`Format non pris en charge : ${unsupported.name}`);
      return;
    }

    setFiles((prev) => {
      const onlyImages = prev.filter((f) => !isPdfFile(f));
      return [...onlyImages, ...incoming].slice(0, 25);
    });
  }

  function moveFile(index: number, delta: -1 | 1) {
    setFiles((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!selectedModuleId) {
      setErrorMsg("Veuillez choisir un module.");
      return;
    }
    if (title.trim().length < 3) {
      setErrorMsg("Veuillez saisir un titre descriptif (min. 3 caractères).");
      return;
    }
    if (files.length === 0) {
      setErrorMsg("Veuillez sélectionner un PDF ou au moins une image.");
      return;
    }

    setIsSubmitting(true);
    try {
      const { resource, error } = await prepareAndUploadResource({
        moduleId: selectedModuleId,
        category,
        title: title.trim(),
        uploaderName: uploaderName.trim(),
        files,
        formOpenedAt: formOpenedAtRef.current,
        honeypot,
        turnstileToken,
        onProgress: (stage, pct) => {
          setProgressStage(stage);
          setProgressPct(pct);
        },
      });

      if (error) {
        setErrorMsg(error);
        setTurnstileReset((v) => v + 1);
        return;
      }

      if (resource) onUploaded(resource);
      setProgressPct(100);
      setSuccessMsg("Ressource publiée avec succès. Merci pour votre partage !");
      setTitle("");
      setFiles([]);
      setTurnstileReset((v) => v + 1);

      setTimeout(() => onClose(), 950);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Erreur inattendue lors de la préparation du PDF."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-md dark:bg-black/70 sm:p-5"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.22 }}
            onClick={(e) => e.stopPropagation()}
            className="glass-blueprint max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-[4px] p-5 sm:p-7"
          >
            <div className="mb-4 flex items-center justify-between border-b border-grid-line pb-3">
              <div>
                <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-blueprint">
                  [ CONTRIBUTION COMMUNAUTAIRE • PDF UNIQUEMENT ]
                </span>
                <h2
                  id="upload-modal-title"
                  className="mt-1 font-pixel text-lg font-bold uppercase text-ink sm:text-xl"
                >
                  Partager une ressource
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer"
                className="rounded-[3px] border border-grid-line bg-surface p-2 text-slate-body transition-colors hover:border-blueprint hover:text-blueprint"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <UploadFormFields
                honeypot={honeypot}
                onHoneypotChange={setHoneypot}
                semesters={semesters}
                activeSemesters={activeSemesters}
                filteredModules={filteredModules}
                selectedSemesterId={selectedSemesterId}
                onSemesterChange={setSelectedSemesterId}
                selectedModuleId={selectedModuleId}
                onModuleChange={setSelectedModuleId}
                category={category}
                onCategoryChange={setCategory}
                title={title}
                onTitleChange={setTitle}
                uploaderName={uploaderName}
                onUploaderNameChange={setUploaderName}
              />

              <FileDropzoneList
                files={files}
                onSelectFiles={handleFileSelection}
                onMoveFile={moveFile}
                onRemoveFile={(idx) =>
                  setFiles((prev) => prev.filter((_, i) => i !== idx))
                }
                onClearFiles={() => setFiles([])}
              />

              <TurnstileWidget
                onToken={setTurnstileToken}
                resetTrigger={turnstileReset}
              />

              {isSubmitting && progressStage && (
                <div className="space-y-1.5 rounded-[3px] border border-blueprint/30 bg-blueprint-tint/60 p-3">
                  <div className="flex items-center justify-between font-mono text-[11px] font-medium text-blueprint">
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {progressStage}
                    </span>
                    <span>{progressPct}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
                    <div
                      className="h-full bg-blueprint transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-[3px] border border-red-400 bg-red-50 px-3 py-2 font-mono text-xs text-red-700 dark:border-red-700 dark:bg-red-950/40 dark:text-red-200">
                  {errorMsg}
                </div>
              )}

              {successMsg && (
                <div className="flex items-center gap-2 rounded-[3px] border border-emerald-400 bg-emerald-50 px-3 py-2 font-mono text-xs text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="rounded-[3px] border border-grid-line bg-surface px-4 py-2 font-mono text-xs font-medium text-slate-body hover:border-ink hover:text-ink"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 rounded-[3px] border border-blueprint bg-blueprint px-5 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-white shadow-blueprint transition-all hover:bg-blueprint-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Traitement...
                    </>
                  ) : (
                    <>
                      <UploadCloud className="h-3.5 w-3.5" />
                      Publier le PDF
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

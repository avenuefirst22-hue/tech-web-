import React, { useEffect, useRef } from 'react';
import { OfficeScene } from '../scene/OfficeScene.js';
import { engine } from '../engine/index.js';

/** Mounts the three.js scene; exposes it via `sceneRef` for camera actions. */
export default function SceneView({ selectedAgent, onSelectAgent, sceneRef, insets }) {
  const host = useRef(null);
  const cb = useRef(onSelectAgent);
  cb.current = onSelectAgent;

  useEffect(() => {
    const scene = new OfficeScene(host.current, engine, { onSelect: (id) => cb.current(id) });
    sceneRef.current = scene;
    return () => { scene.dispose(); sceneRef.current = null; };
  }, [sceneRef]);

  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    s.setSelected(selectedAgent);
    if (selectedAgent) s.focusAgent(selectedAgent);
  }, [selectedAgent, sceneRef]);

  const { left = 0, right = 0, top = 0, bottom = 0 } = insets || {};
  useEffect(() => { sceneRef.current?.setInsets({ left, right, top, bottom }); }, [left, right, top, bottom, sceneRef]);

  return <div className="scene" ref={host} />;
}

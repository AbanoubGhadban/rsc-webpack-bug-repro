"use client";

import React from "react";
import "./PageRed.css";

export default function PageRedClient() {
  return (
    <div className="page-red-container" data-testid="page-red">
      <h1 className="page-red-title">Red Page</h1>
      <p className="page-red-description">
        This page has a red theme. If you see this content WITHOUT red styling,
        that means FOUC is happening!
      </p>
      <div className="page-red-box">
        <p>This box should have a red border and light red background.</p>
      </div>
      <div className="page-red-sentinel" data-testid="red-sentinel">
        CSS Loaded Sentinel
      </div>
    </div>
  );
}

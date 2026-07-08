"use client";

import React from "react";
import "./PageBlue.css";

export default function PageBlueClient() {
  return (
    <div className="page-blue-container" data-testid="page-blue">
      <h1 className="page-blue-title">Blue Page</h1>
      <p className="page-blue-description">
        This page has a blue theme. If you see this content WITHOUT blue
        styling, that means FOUC is happening!
      </p>
      <div className="page-blue-box">
        <p>This box should have a blue border and light blue background.</p>
      </div>
      <div className="page-blue-sentinel" data-testid="blue-sentinel">
        CSS Loaded Sentinel
      </div>
    </div>
  );
}

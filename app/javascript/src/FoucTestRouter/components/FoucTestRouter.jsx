"use client";

import React, { Suspense } from "react";
import { Routes, Route, Link } from "react-router-dom";
import RSCRoute from "react-on-rails-pro/RSCRoute";

export default function FoucTestRouter({ basePath = "/fouc_test" }) {
  return (
    <div>
      <nav
        style={{
          padding: "20px",
          backgroundColor: "#f0f0f0",
          marginBottom: "20px",
        }}
      >
        <h1>FOUC Test - Client Side Navigation</h1>
        <ul
          style={{
            listStyle: "none",
            padding: 0,
            display: "flex",
            gap: "20px",
          }}
        >
          <li>
            <Link
              to={`${basePath}/red`}
              data-testid="link-red"
              style={{ fontSize: "18px", fontWeight: "bold" }}
            >
              Go to Red Page
            </Link>
          </li>
          <li>
            <Link
              to={`${basePath}/blue`}
              data-testid="link-blue"
              style={{ fontSize: "18px", fontWeight: "bold" }}
            >
              Go to Blue Page
            </Link>
          </li>
        </ul>
      </nav>
      <Suspense
        fallback={<div data-testid="loading-fallback">Loading page...</div>}
      >
        <Routes>
          <Route
            path={`${basePath}/red`}
            element={
              <Suspense
                fallback={
                  <div data-testid="red-loading">Loading Red Page...</div>
                }
              >
                <RSCRoute
                  componentName="PageRed"
                  componentProps={{}}
                  ssr={false}
                />
              </Suspense>
            }
          />
          <Route
            path={`${basePath}/blue`}
            element={
              <Suspense
                fallback={
                  <div data-testid="blue-loading">Loading Blue Page...</div>
                }
              >
                <RSCRoute
                  componentName="PageBlue"
                  componentProps={{}}
                  ssr={false}
                />
              </Suspense>
            }
          />
          <Route
            path={basePath}
            element={
              <div
                data-testid="home-page"
                style={{ padding: "40px", textAlign: "center" }}
              >
                <h2>Welcome to FOUC Test</h2>
                <p>Click on a link above to navigate to a styled RSC page.</p>
                <p>
                  CSS files are delayed by 10 seconds to test for Flash of
                  Unstyled Content.
                </p>
              </div>
            }
          />
        </Routes>
      </Suspense>
    </div>
  );
}

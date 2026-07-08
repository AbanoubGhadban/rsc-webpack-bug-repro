import React from "react";
import StyledCard from "../components/StyledCard";

export default function StyledDemo() {
  const serverTimestamp = new Date().toISOString();
  return (
    <div>
      <StyledCard
        label="React on Rails Pro (RSC)"
        serverMessage={`Rendered on server at ${serverTimestamp}`}
      />
    </div>
  );
}

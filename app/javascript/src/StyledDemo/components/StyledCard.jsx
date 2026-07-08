"use client";

import React, { useState } from "react";
import styled from "styled-components";

const Container = styled.div`
  background-color: #2d1b69;
  padding: 2rem;
  border-radius: 12px;
  max-width: 600px;
  margin: 2rem auto;
  font-family: sans-serif;
`;

const Title = styled.h1`
  color: #00ff88;
  font-size: 2rem;
  margin-bottom: 1rem;
`;

const Description = styled.p`
  color: #e0e0e0;
  font-size: 1.1rem;
  line-height: 1.6;
`;

const StyledButton = styled.button`
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  padding: 12px 24px;
  border: none;
  border-radius: 8px;
  font-size: 1rem;
  cursor: pointer;
  margin-top: 1rem;

  &:hover {
    opacity: 0.9;
  }
`;

const Badge = styled.span`
  display: inline-block;
  background-color: #ff6b6b;
  color: white;
  padding: 4px 12px;
  border-radius: 20px;
  font-size: 0.85rem;
  margin-bottom: 1rem;
`;

const Counter = styled.div`
  margin-top: 1rem;
  color: #ffd93d;
  font-size: 1.5rem;
  font-weight: bold;
`;

export default function StyledCard({ label, serverMessage }) {
  const [count, setCount] = useState(0);

  return (
    <Container data-testid="styled-container">
      <Badge data-testid="styled-badge">{label}</Badge>
      <Title data-testid="styled-title">Styled Components Demo</Title>
      {serverMessage && (
        <Description style={{ color: "#ffd93d", fontStyle: "italic" }}>
          Server says: {serverMessage}
        </Description>
      )}
      <Description data-testid="styled-description">
        This component uses styled-components for CSS-in-JS styling. If you can
        see purple background, green title, and gradient button,
        styled-components is working correctly.
      </Description>
      <StyledButton
        data-testid="styled-button"
        onClick={() => setCount((c) => c + 1)}
      >
        Click Me
      </StyledButton>
      <Counter data-testid="styled-counter">Count: {count}</Counter>
    </Container>
  );
}

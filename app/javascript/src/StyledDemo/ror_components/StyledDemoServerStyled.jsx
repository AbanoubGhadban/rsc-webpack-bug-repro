import React from "react";
import styled from "styled-components";

const Container = styled.div`
  background-color: #1a472a;
  padding: 2rem;
  border-radius: 12px;
  max-width: 600px;
  margin: 2rem auto;
  font-family: sans-serif;
`;

const Title = styled.h1`
  color: #ffd700;
  font-size: 2rem;
  margin-bottom: 1rem;
`;

const Description = styled.p`
  color: #e0e0e0;
  font-size: 1.1rem;
  line-height: 1.6;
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

export default function StyledDemoServerStyled() {
  const timestamp = new Date().toISOString();
  return (
    <Container data-testid="rsc-styled-container">
      <Badge data-testid="rsc-styled-badge">
        Server Component (no 'use client')
      </Badge>
      <Title data-testid="rsc-styled-title">Styled in Server Component</Title>
      <Description data-testid="rsc-styled-desc">
        This component uses styled-components DIRECTLY in a React Server
        Component — no 'use client' directive. Green background and gold title
        mean it works. Rendered at: {timestamp}
      </Description>
    </Container>
  );
}

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('App', () => {
  it('renders starter heading', () => {
    render(<App />);
    expect(screen.getByText(/Firebase \+ Vite \+ Tailwind Starter/i)).toBeInTheDocument();
  });
});

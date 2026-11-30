import { describe, expect, it } from 'vitest';
import { about, experience, projects, resumeUrl } from './content';

describe('content', () => {
  it('lists the seven projects in order', () => {
    expect(projects.map(p => p.id)).toEqual([
      'casa',
      'pipeline',
      'iris',
      'mais',
      'roy-flow',
      'clipper',
      'sweep',
    ]);
  });

  it('gives every project a laptop or phone device', () => {
    for (const p of projects) {
      expect(['laptop', 'phone', 'laptop-phone']).toContain(p.device);
    }
  });

  it('shows casa on a laptop and a phone', () => {
    expect(projects.find(p => p.id === 'casa').device).toBe('laptop-phone');
  });

  it('marks every project except the pipeline as a real (non-simulated) demo', () => {
    const real = projects.filter(p => !p.simulated).map(p => p.id);
    expect(real).toEqual(['casa', 'iris', 'mais', 'roy-flow', 'clipper', 'sweep']);
  });

  it('keeps unconfirmed facts and phone numbers out', () => {
    const text = JSON.stringify({ projects, experience, about });
    expect(text).not.toMatch(/5\.4M|290\+|3D product graphics/);
    expect(text).not.toMatch(/\+?1?\s*\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/);
    expect(text).not.toMatch(/tel:/i);
  });

  it('has no code link for Casa Di Lumo', () => {
    const casa = projects.find(p => p.id === 'casa');
    expect(casa.links.some(l => l.href.includes('github.com'))).toBe(false);
  });

  it('credits Dictate as inspired by Wispr Flow', () => {
    expect(projects.find(p => p.id === 'roy-flow').note).toBe('Inspired by Wispr Flow');
  });

  it('uses the résumé role titles', () => {
    expect(experience[0].title).toBe('AI Product Manager Intern');
  });

  it('exports experience, about and the résumé url', () => {
    expect(experience.map(r => r.org)).toEqual(['Intact', 'Casa Di Lumo', 'McGill CSUS']);
    expect(about.paragraphs).toHaveLength(2);
    expect(resumeUrl).toBe('/roy-elia-resume.pdf');
  });
});

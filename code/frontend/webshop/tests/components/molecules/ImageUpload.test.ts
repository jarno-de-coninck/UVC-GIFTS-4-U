import { render, screen, fireEvent } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import ImageUpload from '../../../src/lib/components/molecules/ImageUpload.svelte';

const image = (name = 'photo.png', type = 'image/png') => new File(['image'], name, { type });
const choose = (file: File) => fireEvent.change(screen.getByLabelText('Your photo'), { target: { files: [file] } });

describe('ImageUpload', () => {
  it('says which files are allowed', () => {
    render(ImageUpload, { label: 'Your photo', upload: vi.fn() });

    expect(screen.getByLabelText('Your photo')).toHaveAttribute('accept', 'image/png,image/jpeg');
    expect(screen.getByText('PNG or JPG')).toBeInTheDocument();
  });

  it('shows the image after the upload, and that it is busy before', async () => {
    let finish!: (url: string) => void;
    render(ImageUpload, { label: 'Your photo', upload: () => new Promise((resolve) => (finish = resolve)) });

    await choose(image());
    expect(screen.getByRole('status')).toHaveTextContent('Uploading...');
    finish('/api/webshop/uploads/a.png');

    expect(await screen.findByRole('img', { name: 'Your photo, uploaded' })).toHaveAttribute(
      'src',
      'http://localhost:3000/api/webshop/uploads/a.png'
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows why the upload failed, and can try another one', async () => {
    const upload = vi.fn().mockRejectedValueOnce(new Error('The webshop is down')).mockResolvedValue('/api/webshop/uploads/b.png');
    render(ImageUpload, { label: 'Your photo', upload });

    await choose(image());
    expect(await screen.findByRole('alert')).toHaveTextContent('The webshop is down');
    await choose(image());

    expect(await screen.findByRole('img')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the last chosen file when an earlier upload is slower', async () => {
    const finish: ((url: string) => void)[] = [];
    render(ImageUpload, { label: 'Your photo', upload: () => new Promise((resolve) => finish.push(resolve)) });

    await choose(image('first.png'));
    await choose(image('second.png'));
    finish[1]('/api/webshop/uploads/second.png');
    expect(await screen.findByRole('img')).toBeInTheDocument();
    finish[0]('/api/webshop/uploads/first.png');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.getByRole('img').getAttribute('src')).toContain('second.png');
  });
});

export interface ProfileObject {
  bio: string;
}

export interface Root {
  id: number;
  username: string;
  active: boolean;
  score: number;
  roles: string[];
  profile: ProfileObject;
}
